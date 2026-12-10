import { useEffect, useState } from "react";
import * as game from "../game/engine.js";
import * as online from "../game/online.js";

const fmtDate = (s) => { const d = new Date(s); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
// What a failed request means to a player: offline, or the server is asleep or broken.
const why = (e) => (!navigator.onLine ? "인터넷에 연결되어 있지 않다" : e && /bad credentials/.test(e.message) ? "로그인이 풀렸다 · 계정 탭에서 로그아웃한 뒤 다시 로그인해라" : "서버에 닿지 않는다 · 잠시 뒤 다시 해 보라");

// Online: account, rankings, the stage gallery and cloud saves, as one menu page.
export default function Online({ info }) {
  const [acc, setAcc] = useState(online.account());
  const [tab, setTab] = useState("rank");
  const [msg, setMsg] = useState({ text: "", bad: false });
  const [status, setStatus] = useState("wait"); // wait | ok | down
  const say = (text, bad = false) => setMsg({ text, bad });
  const fail = (e) => say(why(e), true);
  const ping = () => { setStatus("wait"); online.ping().then(() => setStatus("ok"), () => setStatus("down")); };
  useEffect(ping, []);

  return (
    <div className="online" id="online">
      <div className="onhead">
        <h2 className="pagetitle">온라인</h2>
        <button type="button" className={"pill " + status} id="onStatus" onClick={ping}>
          {status === "ok" ? "● 서버 연결됨" : status === "down" ? "● 연결 안 됨 · 다시 시도" : "● 확인 중…"}
        </button>
      </div>
      {!acc ? <SignIn onDone={(a, fresh) => { setAcc(a); say(`어서 와라, ${a.name}`); if (!fresh) offerCloud(say); }} say={say} fail={fail} /> : (
        <>
          <p className="who">자객 <b>{acc.name}</b></p>
          <div className="seg" role="tablist">
            {[["rank", "랭킹"], ["gallery", "막 갤러리"], ["cloud", "저장"], ["me", "계정"]].map(([k, n]) => (
              <button key={k} type="button" role="tab" id={"on-" + k} aria-selected={tab === k} className={"segb" + (tab === k ? " on" : "")} onClick={() => { setTab(k); say(""); }}>{n}</button>
            ))}
          </div>
          {tab === "rank" && <Ranking info={info} fail={fail} />}
          {tab === "gallery" && <Gallery fail={fail} say={say} />}
          {tab === "cloud" && <Cloud say={say} fail={fail} />}
          {tab === "me" && <Account acc={acc} onChange={setAcc} say={say} fail={fail} />}
        </>
      )}
      {msg.text && <p className={"onmsg" + (msg.bad ? " bad" : "")} id="onMsg" role="status">{msg.text}</p>}
    </div>
  );
}

// What a login/sign-up refusal means, in words.
const AUTH_ERR = {
  bad_user: "아이디는 영어 소문자·숫자·_ 로 3~16자",
  bad_pass: "비밀번호는 6자 이상",
  taken: "이미 쓰는 아이디다 · 다른 아이디를 골라라",
  bad_login: "아이디나 비밀번호가 틀렸다",
  locked: "비밀번호를 여러 번 틀려 10분 동안 잠겼다",
};
const authFail = (say, fail) => (e) => (AUTH_ERR[e && e.message] ? say(AUTH_ERR[e.message], true) : fail(e));
const USER_RE = /^[a-z0-9_]{3,16}$/;

// After logging in on a device, bring the cloud save down if it is further along than this one.
function offerCloud(say) {
  online.cloudGet().then((r) => {
    const here = game.exportSave().unlocked;
    if (r && r.data && r.data.unlocked > here && confirm(`클라우드에 ${r.data.unlocked - 1}막까지 깬 저장이 있다. 이 기기(${here - 1}막)를 그것으로 바꿀까?`)) {
      const err = game.importSave(r.data);
      say(err || "클라우드 저장을 불러왔다. 다시 시작한다…", !!err);
    }
  }, () => {});
}

function SignIn({ onDone, say, fail }) {
  const [mode, setMode] = useState("login"); // login | signup
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [see, setSee] = useState(false);
  const u = user.trim().toLowerCase();
  const problem = mode === "login" ? (!u || !pass ? " " : "")
    : !USER_RE.test(u) ? (u ? AUTH_ERR.bad_user : " ") : pass.length < 6 ? (pass ? AUTH_ERR.bad_pass : " ") : pass !== pass2 ? (pass2 ? "비밀번호 확인이 다르다" : " ") : "";
  const go = () => {
    if (problem || busy) return;
    setBusy(true);
    const p = mode === "login" ? online.login(u, pass) : online.signup(u, pass, name.trim() || u);
    p.then((a) => onDone(a, mode === "signup"), authFail(say, fail)).finally(() => setBusy(false));
  };
  const enter = (e) => e.key === "Enter" && go();
  const switchTo = (m) => { setMode(m); setPass(""); setPass2(""); say(""); };
  return (
    <div className="oncard">
      <div className="seg" role="tablist">
        <button type="button" role="tab" id="onModeLogin" aria-selected={mode === "login"} className={"segb" + (mode === "login" ? " on" : "")} onClick={() => switchTo("login")}>로그인</button>
        <button type="button" role="tab" id="onModeSignup" aria-selected={mode === "signup"} className={"segb" + (mode === "signup" ? " on" : "")} onClick={() => switchTo("signup")}>회원가입</button>
      </div>
      {mode === "signup" && (
        <ul className="perks">
          <li><b>🏆 랭킹</b> 내 기록이 전 세계 순위표에 오른다</li>
          <li><b>🗺 막 갤러리</b> 내가 만든 막을 올리고 남의 막을 한다</li>
          <li><b>☁ 저장</b> 폰을 바꿔도 로그인만 하면 진행이 이어진다</li>
        </ul>
      )}
      <form className="authform" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <input id="onUser" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={16} placeholder="아이디" value={user} onChange={(e) => setUser(e.target.value)} onKeyDown={enter} />
        <div className="passrow">
          <input id="onPass" type={see ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} maxLength={72} placeholder={mode === "login" ? "비밀번호" : "비밀번호 (6자 이상)"} value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={enter} />
          <button type="button" id="onSee" className="see" aria-pressed={see} aria-label={see ? "비밀번호 숨기기" : "비밀번호 보기"} onClick={() => setSee(!see)}>{see ? "숨기기" : "보기"}</button>
        </div>
        {mode === "signup" && <>
          <input id="onPass2" type={see ? "text" : "password"} autoComplete="new-password" maxLength={72} placeholder="비밀번호 확인" value={pass2} onChange={(e) => setPass2(e.target.value)} onKeyDown={enter} />
          <input id="onName" maxLength={16} placeholder="자객 이름 · 랭킹에 보인다 (비우면 아이디)" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={enter} />
        </>}
        {problem.trim() && <p className="note bad" id="onHint">{problem}</p>}
        <button className="primary big" type="submit" id="onGo" disabled={!!problem || busy}>
          {busy ? "잠시만…" : mode === "login" ? "로그인" : "가입하고 시작"}
        </button>
      </form>
      <p className="note">{mode === "login" ? <>처음이라면 <button type="button" className="linkbtn" onClick={() => switchTo("signup")}>회원가입</button></> : <>이미 아이디가 있다면 <button type="button" className="linkbtn" onClick={() => switchTo("login")}>로그인</button></>}</p>
    </div>
  );
}

function Account({ acc, onChange, say, fail }) {
  const [name, setName] = useState(acc.name);
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const u = user.trim().toLowerCase();
  const claim = () => online.claim(u, pass).then((a) => { onChange({ ...a }); setPass(""); say("아이디를 만들었다 · 이제 어느 기기에서든 로그인할 수 있다"); }, authFail(say, fail));
  return (
    <div className="oncard">
      {acc.username ? <p className="note" id="onId">아이디 <b>{acc.username}</b> · 다른 기기에서는 이 아이디로 로그인하면 된다</p> : (
        <div className="claim" id="onClaim">
          <h3>아이디 만들기</h3>
          <p className="note">이 계정에는 아직 아이디가 없다. 만들어 두면 다른 기기에서 로그인해 이어 할 수 있다.</p>
          <input autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={16} placeholder="아이디 (영어 소문자·숫자·_ 3~16자)" value={user} onChange={(e) => setUser(e.target.value)} />
          <input type="password" autoComplete="new-password" maxLength={72} placeholder="비밀번호 (6자 이상)" value={pass} onChange={(e) => setPass(e.target.value)} />
          <button type="button" className="primary big" disabled={!USER_RE.test(u) || pass.length < 6} onClick={claim}>아이디 만들기</button>
        </div>
      )}
      <label className="lbl" htmlFor="onRename">자객 이름 (랭킹에 보이는 이름)</label>
      <div className="inrow">
        <input id="onRename" maxLength={16} value={name} onChange={(e) => setName(e.target.value)} />
        <button type="button" disabled={!name.trim() || name === acc.name} onClick={() => online.rename(name).then(() => { onChange({ ...online.account() }); say("이름을 바꿨다"); }, fail)}>바꾸기</button>
      </div>
      <button type="button" className="ghost danger" id="onLogout" onClick={() => {
        if (confirm(acc.username ? "이 기기에서 로그아웃할까?" : "아이디가 없는 계정이다. 로그아웃하면 다시 돌아올 수 없다. 그래도 할까?")) { online.cloudPut(game.exportSave()).catch(() => {}).finally(() => { online.signOut(); onChange(null); }); }
      }}>로그아웃</button>
    </div>
  );
}

function Ranking({ info, fail }) {
  const [kind, setKind] = useState("lv");
  const [lv, setLv] = useState(Math.max(1, info.next - 1 || 1));
  const [boss, setBoss] = useState(0);
  const [data, setData] = useState(null);
  const key = kind === "lv" ? `lv:${info.diff}:${lv - 1}` : kind === "boss" ? `boss:${info.diff}:${boss}` : `${kind}:${info.diff}`;
  useEffect(() => { setData(null); const t = setTimeout(() => online.board(key).then(setData, (e) => { setData({ err: true }); fail(e); }), 250); return () => clearTimeout(t); }, [key]);
  const fmt = (v) => (kind === "tower" ? v + "층" : v.toFixed(1) + "초");
  const step = (d) => setLv(Math.max(1, Math.min(info.levels.length, lv + d)));
  return (
    <div className="oncard">
      <div className="chips4">
        {[["lv", "막"], ["tower", "시련의 탑"], ["boss", "보스전"], ["bonus", "보너스"]].map(([k, n]) => (
          <button key={k} type="button" className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{n}</button>
        ))}
      </div>
      {kind === "lv" && (
        <div className="stepper">
          <button type="button" aria-label="이전 막" onClick={() => step(-1)}>‹</button>
          <label><input id="onLv" type="number" inputMode="numeric" min={1} max={info.levels.length} value={lv} onChange={(e) => setLv(Math.max(1, Math.min(info.levels.length, Number(e.target.value) || 1)))} />막</label>
          <button type="button" aria-label="다음 막" onClick={() => step(1)}>›</button>
        </div>
      )}
      {kind === "boss" && <select className="wide" value={boss} onChange={(e) => setBoss(Number(e.target.value))}>{info.bosses.map((b) => <option key={b.k} value={b.k}>{b.name}</option>)}</select>}
      <p className="note">{info.diffName} 난이도 순위 · {kind === "tower" ? "높은 층" : "빠른 시간"} 순</p>
      {!data ? <p className="note">불러오는 중…</p> : data.err ? <p className="note">순위를 불러오지 못했다</p> : (
        <ol className="board" id="onBoard">
          {data.top.length === 0 && <li className="empty">아직 기록이 없다 · 첫 번째가 되어라</li>}
          {data.top.map((r, k) => <li key={k} className={(r.me ? "me " : "") + (r.rank <= 3 ? "r" + r.rank : "")}><b>{r.rank <= 3 ? ["🥇", "🥈", "🥉"][r.rank - 1] : r.rank}</b><span>{r.name}</span><i>{fmt(r.value)}</i></li>)}
          {data.me && !data.top.some((r) => r.me) && <li className="me"><b>{data.me.rank}</b><span>나</span><i>{fmt(data.me.value)}</i></li>}
          {data.total > 0 && <li className="total">{data.total}명 기록</li>}
        </ol>
      )}
    </div>
  );
}

function Gallery({ fail, say }) {
  const [sort, setSort] = useState("new");
  const [list, setList] = useState(null);
  const load = () => online.gallery(sort).then(setList, (e) => { setList([]); fail(e); });
  useEffect(() => { setList(null); load(); }, [sort]);
  const play = (st) => online.stage(st.id).then((s) => s && game.playShared(s.code, s.author)).catch(fail);
  const like = (st) => online.like(st.id).then(load, fail);
  const del = (st) => { if (confirm(`'${st.name}'을(를) 갤러리에서 내릴까?`)) online.removeStage(st.id).then(() => { say("내렸다"); load(); }, fail); };
  return (
    <div className="oncard">
      <div className="chips4">
        {[["new", "새 막"], ["top", "인기"], ["played", "많이 한"]].map(([k, n]) => <button key={k} type="button" className={sort === k ? "on" : ""} onClick={() => setSort(k)}>{n}</button>)}
      </div>
      <button type="button" className="ghost" onClick={game.openEditor}>✎ 내 막 만들어 올리기</button>
      {!list ? <p className="note">불러오는 중…</p> : (
        <div className="gallery" id="onGallery">
          {list.length === 0 && <p className="note">아직 올라온 막이 없다 · 막 만들기에서 첫 막을 올려 보라</p>}
          {list.map((st) => (
            <div key={st.id} className="gcard">
              <button type="button" className="gplay" onClick={() => play(st)}>
                <b>{st.name}</b>
                <small>{st.author} · {fmtDate(st.created_at)} · {st.plays}번 플레이</small>
                <span className="go">▶</span>
              </button>
              <div className="gact">
                <button type="button" className={st.liked ? "liked" : ""} aria-label="좋아요" onClick={() => like(st)}>{st.liked ? "♥" : "♡"} {st.likes}</button>
                {st.mine && <button type="button" onClick={() => del(st)}>내리기</button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Cloud({ say, fail }) {
  const [info, setInfo] = useState(null);
  const refresh = () => online.cloudGet().then(setInfo, (e) => { setInfo({ err: true }); fail(e); });
  useEffect(() => { refresh(); }, []);
  const up = () => online.cloudPut(game.exportSave()).then(() => { say("클라우드에 저장했다"); refresh(); }, fail);
  const down = () => {
    if (!info || !info.data) return;
    if (!confirm("이 기기의 진행 상황을 클라우드 저장으로 바꿉니다. 계속할까요?")) return;
    const err = game.importSave(info.data);
    say(err || "불러왔다. 다시 시작한다…", !!err);
  };
  return (
    <div className="oncard">
      <p className="cloudat" id="onCloudAt">{!info ? "확인하는 중…" : info.err ? "클라우드를 확인하지 못했다" : info.data ? <>☁ 마지막 저장 <b>{fmtDate(info.updated_at)}</b> · {Math.max(0, info.data.unlocked - 1)}막까지 깸</> : "아직 클라우드에 저장된 것이 없다"}</p>
      <button type="button" className="primary big" id="onUp" onClick={up}>지금 클라우드에 저장</button>
      <button type="button" className="big" id="onDown" disabled={!info || !info.data} onClick={down}>클라우드에서 불러오기</button>
      <p className="note">로그인해 있으면 메뉴로 돌아올 때마다 자동으로 저장된다. 새 폰에서는 같은 아이디로 로그인하면 불러올지 물어본다.</p>
    </div>
  );
}
