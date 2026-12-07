import { useEffect, useState } from "react";
import * as game from "../game/engine.js";
import * as online from "../game/online.js";

const fmtDate = (s) => { const d = new Date(s); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
// What a failed request means to a player: offline, or the server is asleep or broken.
const why = (e) => (!navigator.onLine ? "인터넷에 연결되어 있지 않다" : e && /bad credentials/.test(e.message) ? "계정 정보가 맞지 않는다 · 더보기 → 계정에서 다시 연결해라" : "서버에 닿지 않는다 · 잠시 뒤 다시 해 보라");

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
      {!acc ? <SignIn onDone={(a) => { setAcc(a); say(`어서 와라, ${a.name}`); }} say={say} fail={fail} /> : (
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

function SignIn({ onDone, say, fail }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const start = () => { setBusy(true); online.register(name).then(onDone, fail).finally(() => setBusy(false)); };
  const link = () => { setBusy(true); online.link(code).then(() => onDone(online.account()), () => say("연결 코드가 틀렸다 · 다른 기기의 온라인 → 계정에서 다시 복사해라", true)).finally(() => setBusy(false)); };
  return (
    <div className="oncard">
      <h3>이름 하나면 시작</h3>
      <ul className="perks">
        <li><b>🏆 랭킹</b> 내 기록이 전 세계 순위표에 오른다</li>
        <li><b>🗺 막 갤러리</b> 내가 만든 막을 올리고 남의 막을 한다</li>
        <li><b>☁ 저장</b> 폰을 바꿔도 진행이 그대로 이어진다</li>
      </ul>
      <input id="onName" maxLength={16} placeholder="자객 이름 (16자까지)" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && start()} />
      <button className="primary big" type="button" id="onStart" disabled={!name.trim() || busy} onClick={start}>{busy ? "만드는 중…" : "온라인 시작"}</button>
      <details className="sub">
        <summary>다른 기기에서 이미 시작했다면</summary>
        <p className="note">그 기기의 온라인 → 계정 → '연결 코드 복사'로 받은 코드를 붙여 넣어라.</p>
        <input id="onLinkIn" placeholder="연결 코드" value={code} onChange={(e) => setCode(e.target.value)} />
        <button type="button" className="big" id="onLink" disabled={!code.trim() || busy} onClick={link}>이 기기 연결</button>
      </details>
    </div>
  );
}

function Account({ acc, onChange, say, fail }) {
  const [name, setName] = useState(acc.name);
  const copy = () => {
    const c = online.linkCode();
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(c).then(() => say("연결 코드를 복사했다 · 다른 기기의 온라인 화면에 붙여 넣어라"), () => say("복사가 막혔다 · 아래 칸을 길게 눌러 복사해라"));
  };
  const [show, setShow] = useState(false);
  return (
    <div className="oncard">
      <label className="lbl" htmlFor="onRename">이름</label>
      <div className="inrow">
        <input id="onRename" maxLength={16} value={name} onChange={(e) => setName(e.target.value)} />
        <button type="button" disabled={!name.trim() || name === acc.name} onClick={() => online.rename(name).then(() => { onChange({ ...online.account() }); say("이름을 바꿨다"); }, fail)}>바꾸기</button>
      </div>
      <h3>다른 기기에서 이어하기</h3>
      <p className="note">연결 코드는 비밀번호와 같다. 남에게 보이지 마라.</p>
      <button type="button" className="big" id="onCopyLink" onClick={copy}>연결 코드 복사</button>
      <button type="button" className="ghost" id="onShowLink" onClick={() => setShow(!show)}>{show ? "코드 숨기기" : "코드 직접 보기"}</button>
      {show && <textarea className="xfercode" readOnly rows={2} value={online.linkCode()} onFocus={(e) => e.target.select()} aria-label="연결 코드" />}
      <button type="button" className="ghost danger" onClick={() => { if (confirm("이 기기에서 로그아웃할까? 연결 코드가 없으면 이 계정으로 돌아올 수 없다.")) { online.signOut(); onChange(null); } }}>로그아웃</button>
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
      <p className="note">로그인해 있으면 메뉴로 돌아올 때마다 자동으로 저장된다. 새 폰에서는 연결 코드로 로그인한 뒤 '불러오기'를 눌러라.</p>
    </div>
  );
}
