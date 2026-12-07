-- ID/password login for 줄타는 자객. Each login opens its own session token (stored only as a hash),
-- so signing in on a new phone does not sign out the old one. Repeated wrong passwords lock the ID briefly.
alter table public.ra_players
  add column username text unique check (username ~ '^[a-z0-9_]{3,16}$'),
  add column pass_hash text,
  add column fails integer not null default 0,
  add column locked_until timestamptz;

create table public.ra_sessions (
  token_hash text primary key,
  player_id uuid not null references public.ra_players(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index ra_sessions_player on public.ra_sessions (player_id);
alter table public.ra_sessions enable row level security;

-- A request is signed in with either the account's original secret or any open session token.
create or replace function public.ra_auth(p_id uuid, p_secret text) returns void
language plpgsql security definer set search_path = '' as $$
declare h text := encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex');
begin
  if not exists (select 1 from public.ra_players where id = p_id and secret_hash = h)
     and not exists (select 1 from public.ra_sessions where player_id = p_id and token_hash = h) then
    raise exception 'bad credentials' using errcode = '28000';
  end if;
end $$;

create or replace function public.ra_open_session(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  insert into public.ra_sessions (token_hash, player_id) values (encode(extensions.digest(v, 'sha256'), 'hex'), p_id);
  return v;
end $$;

-- Errors come back as {"error": ...} rather than exceptions, so a failed attempt still counts against the lockout.
create or replace function public.ra_signup(p_user text, p_pass text, p_name text) returns json
language plpgsql security definer set search_path = '' as $$
declare u text := lower(btrim(coalesce(p_user, ''))); v_id uuid;
begin
  if u !~ '^[a-z0-9_]{3,16}$' then return json_build_object('error', 'bad_user'); end if;
  if char_length(coalesce(p_pass, '')) not between 6 and 72 then return json_build_object('error', 'bad_pass'); end if;
  if exists (select 1 from public.ra_players where username = u) then return json_build_object('error', 'taken'); end if;
  insert into public.ra_players (name, secret_hash, username, pass_hash)
  values (left(coalesce(nullif(btrim(p_name), ''), u), 16), encode(extensions.gen_random_bytes(32), 'hex'), u,
          extensions.crypt(p_pass, extensions.gen_salt('bf', 8)))
  returning id into v_id;
  return json_build_object('id', v_id, 'secret', public.ra_open_session(v_id), 'name', left(coalesce(nullif(btrim(p_name), ''), u), 16), 'username', u);
end $$;

create or replace function public.ra_login(p_user text, p_pass text) returns json
language plpgsql security definer set search_path = '' as $$
declare u text := lower(btrim(coalesce(p_user, ''))); p public.ra_players;
begin
  select * into p from public.ra_players where username = u;
  if p.id is null then return json_build_object('error', 'bad_login'); end if;
  if p.locked_until is not null and p.locked_until > now() then return json_build_object('error', 'locked'); end if;
  if p.pass_hash is null or extensions.crypt(coalesce(p_pass, ''), p.pass_hash) <> p.pass_hash then
    update public.ra_players set fails = fails + 1,
      locked_until = case when fails + 1 >= 8 then now() + interval '10 minutes' else null end
    where id = p.id;
    return json_build_object('error', 'bad_login');
  end if;
  update public.ra_players set fails = 0, locked_until = null where id = p.id;
  return json_build_object('id', p.id, 'secret', public.ra_open_session(p.id), 'name', p.name, 'username', p.username);
end $$;

-- Gives an account made before logins existed an ID and password.
create or replace function public.ra_claim(p_id uuid, p_secret text, p_user text, p_pass text) returns json
language plpgsql security definer set search_path = '' as $$
declare u text := lower(btrim(coalesce(p_user, '')));
begin
  perform public.ra_auth(p_id, p_secret);
  if u !~ '^[a-z0-9_]{3,16}$' then return json_build_object('error', 'bad_user'); end if;
  if char_length(coalesce(p_pass, '')) not between 6 and 72 then return json_build_object('error', 'bad_pass'); end if;
  if exists (select 1 from public.ra_players where username = u and id <> p_id) then return json_build_object('error', 'taken'); end if;
  update public.ra_players set username = u, pass_hash = extensions.crypt(p_pass, extensions.gen_salt('bf', 8)) where id = p_id;
  return json_build_object('username', u);
end $$;

create or replace function public.ra_logout(p_id uuid, p_secret text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.ra_sessions where player_id = p_id and token_hash = encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex');
end $$;

revoke all on function public.ra_open_session(uuid) from public, anon, authenticated;
revoke all on function public.ra_auth(uuid, text) from public, anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['ra_signup(text,text,text)', 'ra_login(text,text)', 'ra_claim(uuid,text,text,text)', 'ra_logout(uuid,text)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;
