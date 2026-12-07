// Online features backed by Supabase: rankings, the stage gallery and cloud saves.
// The browser only calls the ra_* database functions; each write sends the player's id and session token,
// which the server checks against a hash. Everything here fails quietly so the game stays playable offline.
const API = "https://ekdisahabshzffvfytft.supabase.co/rest/v1/rpc/";
const KEY = "sb_publishable_sDVBKQvkD_-eJqMtEV1cWw_uai1eNXo"; // publishable: safe to ship in the page
const ACC_KEY = "rope-assassin-online-v1";

async function rpc(fn, args) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(API + fn, {
      method: "POST", signal: ctl.signal,
      headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify(args || {}),
    });
    const text = await r.text();
    const body = text ? JSON.parse(text) : null;
    if (!r.ok) throw new Error((body && body.message) || "HTTP " + r.status);
    return body;
  } finally { clearTimeout(t); }
}

let acc = null;
try { acc = JSON.parse(localStorage.getItem(ACC_KEY) || "null"); } catch (e) {}
const keep = () => { try { localStorage.setItem(ACC_KEY, JSON.stringify(acc)); } catch (e) {} };
const cred = () => ({ p_id: acc.id, p_secret: acc.secret });

export const account = () => acc;
// Accounts are an ID and password. Each login gets its own session token, kept on this device.
// Server answers {error} for expected failures (taken ID, wrong password) so they read as plain messages.
function signedIn(r) {
  if (!r || r.error) throw new Error(r ? r.error : "no answer");
  acc = { id: r.id, secret: r.secret, name: r.name, username: r.username }; keep();
  return acc;
}
export const signup = (user, pass, name) => rpc("ra_signup", { p_user: user, p_pass: pass, p_name: name }).then(signedIn);
export const login = (user, pass) => rpc("ra_login", { p_user: user, p_pass: pass }).then(signedIn);
// Accounts made before logins existed (name only) pick an ID and password here.
export async function claim(user, pass) {
  const r = await rpc("ra_claim", { ...cred(), p_user: user, p_pass: pass });
  if (!r || r.error) throw new Error(r ? r.error : "no answer");
  acc.username = r.username; keep();
  return acc;
}
export async function rename(name) {
  await rpc("ra_rename", { ...cred(), p_name: name });
  acc.name = name.trim().slice(0, 16); keep();
}
export function signOut() {
  if (acc) rpc("ra_logout", cred()).catch(() => {});
  acc = null; try { localStorage.removeItem(ACC_KEY); } catch (e) {}
}

// Boards: "lv:<diff>:<stage>", "boss:<diff>:<k>", "bonus:<diff>" keep the fastest time; "tower:<diff>" the highest floor.
export function submit(board, value) {
  if (!acc) return Promise.resolve(false);
  return rpc("ra_submit", { ...cred(), p_board: board, p_value: value }).then(() => true, () => false);
}
// A cheap read that tells whether the server (and its tables) answer at all.
export const ping = () => rpc("ra_board", { p_board: "tower:0", p_id: null });
export const board = (b) => rpc("ra_board", { p_board: b, p_id: acc ? acc.id : null });

export const gallery = (sort, offset = 0) => rpc("ra_gallery", { p_sort: sort, p_offset: offset, p_id: acc ? acc.id : null });
export const stage = (id) => rpc("ra_stage", { p_stage: id });
export const upload = (name, code) => rpc("ra_upload", { ...cred(), p_name: name, p_code: code });
export const like = (id) => rpc("ra_like", { ...cred(), p_stage: id });
export const removeStage = (id) => rpc("ra_delete_stage", { ...cred(), p_stage: id });

export const cloudPut = (data) => rpc("ra_save_put", { ...cred(), p_data: data });
export const cloudGet = () => rpc("ra_save_get", cred());
