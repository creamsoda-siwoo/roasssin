import { useEffect, useRef, useState, memo } from "react";
import * as game from "../game/engine.js";
import { LEVELS } from "../game/levels.js";
import Online from "./Online.jsx";

const onOff = (on) => (on ? " 켬" : " 끔");

function Toggle({ id, k, label, info, touchOnly }) {
  const on = info.settings[k];
  return (
    <button className={touchOnly ? "touch-only" : undefined} id={id} type="button" aria-pressed={String(on)} onClick={() => game.toggleSetting(k)}>
      <span>{label}</span><b className={on ? "sw on" : "sw"}>{onOff(on).trim()}</b>
    </button>
  );
}

function LevelTile({ lv }) {
  const title = `${lv.i + 1}막 · ${lv.name}` + (lv.locked ? " (잠김)" : lv.best !== null ? ` · 최고 ${lv.best.toFixed(1)}초` : "");
  return (
    <button type="button" className={"lv" + (lv.best !== null ? " clear" : "")} id={"lv" + lv.i} disabled={lv.locked} title={title} aria-label={title} onClick={() => game.playLevel(lv.i)}>
      <span className="n">{lv.i + 1}</span>
      <span className="best">{lv.best !== null ? "★".repeat(lv.stars) + "☆".repeat(3 - lv.stars) : lv.locked ? "🔒" : ""}</span>
    </button>
  );
}

// Chapter holding the latest unlocked stage.
const chapterOf = (info) => Math.max(0, info.chapters.findIndex((c) => info.next - 1 >= c.a && info.next - 1 < c.b));

// Type a stage number and go straight there (600 stages are a lot of scrolling on a phone).
function JumpTo({ info }) {
  const [n, setN] = useState("");
  const [err, setErr] = useState("");
  const go = () => { const e = game.playNumber(n); setErr(e); if (!e) setN(""); };
  return (
    <form className="jumpto" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <label htmlFor="jumpNum">막 번호로 바로 가기</label>
      <div className="inrow">
        <input id="jumpNum" type="number" inputMode="numeric" min={1} max={info.levels.length} placeholder={`1–${info.next}`} value={n} onChange={(e) => { setN(e.target.value); setErr(""); }} />
        <button type="submit" id="jumpGo" disabled={!n}>가기</button>
      </div>
      {err && <p className="note bad" id="jumpErr">{err}</p>}
    </form>
  );
}

// Bottom tabs of the menu, sized for thumbs on a phone.
const TABS = [["play", "▶", "플레이"], ["modes", "⚔", "모드"], ["online", "🌐", "온라인"], ["more", "☰", "더보기"]];

function Menu({ info, shown, touch, muted, install, tab }) {
  // the stage list shows one chapter at a time (-1 = every stage); reopen on the current chapter
  const [chap, setChap] = useState(() => chapterOf(info));
  useEffect(() => { if (shown) setChap(chapterOf(info)); }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  // keep the selected chapter tab in view in the scrolling tab row
  useEffect(() => {
    if (!shown || tab !== "play") return;
    const el = document.getElementById("ch" + chap);
    const id = requestAnimationFrame(() => { try { el.scrollIntoView({ block: "nearest", inline: "center" }); } catch (e) {} });
    return () => cancelAnimationFrame(id);
  }, [shown, chap, tab]);
  // a new tab starts at the top of the page
  // stages that still have stars to win (cleared with fewer than three, or open but not cleared)
  const [need, setNeed] = useState(false);
  useEffect(() => { if (shown && tab !== "play") game.armBack(); }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (t) => { game.setMenuTab(t); const m = document.getElementById("menu"); if (m) m.scrollTop = 0; };
  const chapLevels = chap < 0 ? info.levels : info.levels.slice(info.chapters[chap].a, info.chapters[chap].b);
  const shownLevels = need ? chapLevels.filter((lv) => !lv.locked && !(lv.best !== null && lv.stars >= 3)) : chapLevels;
  const cur = info.chapters[chapterOf(info)];

  return (
    <div className="overlay" id="menu" hidden={!shown}>
      <div className="panel menu">
        {tab === "play" && (
          <>
            <div className="brand">
              <h1>줄타는<br /> 자객</h1>
              <div className="seal" aria-hidden="true">刺<br />客</div>
            </div>
            <button className="hero" id="bCont" type="button" onClick={game.playContinue}>
              <span className="hero-k">{info.next > 1 ? "이어하기" : "시작하기"}</span>
              <b>{`제${info.next}막`}<em>{info.levels[info.next - 1] ? info.levels[info.next - 1].name : ""}</em></b>
              <small>{cur ? `제${cur.k + 1}장 · ${cur.title} · 깬 막 ${cur.clear}/${cur.b - cur.a}` : ""}</small>
            </button>
            {info.last && (
              <button type="button" className="lastplay" id="bLast" onClick={() => game.playLevel(info.last.i)}>
                ↺ 방금 하던 <b>제{info.last.i + 1}막</b> {info.last.name}
              </button>
            )}
            <p className="startotal" id="starTotal">{info.starTotal}</p>
            <div className="seg" role="radiogroup" aria-label="난이도">
              {["일반", "하드", "마스터"].map((n, d) => (
                <button key={d} type="button" role="radio" id={d === 0 ? "bHard" : undefined} aria-checked={info.diff === d}
                  className={"segb" + (info.diff === d ? " on" : "") + (d === 2 ? " m" : d === 1 ? " h" : "")} onClick={() => game.setDifficulty(d)}>{n}</button>
              ))}
            </div>
            <HardNote info={info} />
            <div className="secthead">
              <h2 className="sect">막 고르기</h2>
              <button type="button" id="bNeed" className={"filt" + (need ? " on" : "")} aria-pressed={need} onClick={() => setNeed(!need)}>★ 별 덜 모은 막만</button>
            </div>
            <div className="chaptabs" id="chapTabs" role="tablist" aria-label="장 고르기">
              <button type="button" role="tab" id="ch-1" aria-selected={chap < 0} className={"chtab all" + (chap < 0 ? " on" : "")} onClick={() => setChap(-1)}>
                <b>전체</b><small>{info.levels.length}막</small>
              </button>
              {info.chapters.map((c) => (
                <button key={c.k} type="button" role="tab" id={"ch" + c.k} aria-selected={chap === c.k} disabled={c.locked}
                  className={"chtab" + (chap === c.k ? " on" : "") + (c.clear === c.b - c.a ? " done" : "")}
                  title={`제${c.k + 1}장 · ${c.title}`} onClick={() => setChap(c.k)}>
                  <b>{c.k + 1}장</b><small>{c.locked ? "🔒" : `★${c.stars}`}</small>
                </button>
              ))}
            </div>
            <JumpTo info={info} />
            {chap >= 0 && (
              <p className="chaphead" id="chapHead">
                제{chap + 1}장 · {info.chapters[chap].title}
                <span>{info.chapters[chap].a + 1}–{info.chapters[chap].b}막 · 깬 막 {info.chapters[chap].clear}/{info.chapters[chap].b - info.chapters[chap].a} · ★ {info.chapters[chap].stars}/{(info.chapters[chap].b - info.chapters[chap].a) * 3}</span>
              </p>
            )}
            <div className="levels" id="levelList">
              {shownLevels.map((lv) => <LevelTile key={lv.i} lv={lv} />)}
              {need && shownLevels.length === 0 && <p className="note empty">{chap < 0 ? "열린 막의 별을 모두 모았다" : "이 장의 별을 모두 모았다"} ★</p>}
            </div>
          </>
        )}

        {tab === "modes" && (
          <>
            <h2 className="pagetitle">모드</h2>
            <div className="cards">
              <ModeCard id="bDaily" icon="☀" title="오늘의 도전" sub={info.daily.replace(/^오늘의 도전 · /, "")} desc="하루 한 막, 특별한 규칙 하나 · 매일 깨면 연속 기록" onClick={game.playDaily} />
              <ModeCard id="bTower" icon="🗼" cls="tower" title="시련의 탑" sub={info.tower.best ? `최고 ${info.tower.best}층` : "기록 없음"} desc="무작위 막을 목숨 셋으로 오른다 · 5층마다 보스 · 층 사이에 축복" onClick={game.playTower} />
              <ModeCard id="bEdit" icon="✎" cls="edit" title="막 만들기" sub="직접 그리고 나누기" desc="타일을 칠해 막을 만들고, 시험해 보고, 링크로 친구에게 보낸다" onClick={game.openEditor} />
              <ModeCard id="bBonus" icon="☠" cls={"bonus" + (info.bonus.cleared ? " cleared" : "")} title="보너스 · 초고난도" sub={info.bonus.cleared ? info.bonus.label.replace(/^보너스 · 초고난도 · /, "") : "미정복"} desc="칠흑 · 불길 추격 · 썩은 들보 · 깃발 없음" onClick={game.playBonus} />
            </div>
            <h2 className="sect" id="bBoss">보스전 <small>{info.bosses.filter((b) => b.cleared).length}/{info.bosses.length}</small></h2>
            <p className="note">본편 진행과 상관없이 언제든 도전한다. 보스마다 쓰러뜨리는 방법이 다르다.</p>
            <div className="srgrid" id="bossList">
              {info.bosses.map((b) => (
                <button key={b.k} type="button" className={"srb" + (b.cleared ? " done" : "")} id={"boss" + b.k} onClick={() => game.playBoss(b.k)}>
                  <b>{b.cleared ? "✓ " : ""}{b.name}</b><small>{b.best ? `최고 ${b.best}` : b.sub}</small>
                </button>
              ))}
            </div>
            <h2 className="sect" id="srTitle">{info.srTitle}</h2>
            <p className="note">구간의 막을 쉬지 않고 이어서 깬다. 죽거나 재시작해도 시간은 흐른다. 구간을 모두 열어야 도전할 수 있다.</p>
            <div className="srgrid" id="srList">
              {info.segments.map((sg, idx) => (
                <button key={idx} type="button" className={"srb" + (sg.all ? " all" : "")} id={"sr" + idx} disabled={sg.locked} onClick={() => game.playRun(sg.a, sg.b)}>
                  <b>{sg.label}</b><small>{sg.sub}</small>
                </button>
              ))}
            </div>
          </>
        )}

        {tab === "online" && <Online info={info} />}

        {tab === "more" && (
          <>
            <h2 className="pagetitle">더보기</h2>
            <Styling style={info.style} shown={shown} />
            <details className="fold" id="settings" open>
              <summary>설정</summary>
              <div className="setlist">
                <button id="bSound" type="button" onClick={game.soundClick}><span>소리</span><b>{muted ? "끔" : "켬"}</b></button>
                <button id="bSpeed" type="button" onClick={game.cycleSpeed}><span>게임 속도 <small>느리면 기록이 남지 않는다</small></span><b>{info.speed}%</b></button>
                <Toggle id="bGhost" k="ghost" label="고스트" info={info} />
                <Toggle id="bAuto" k="autoNext" label={<>자동으로 다음 막 <small>깨면 3초 뒤 바로 시작</small></>} info={info} />
                <Toggle id="bBig" k="big" label="큰 버튼" info={info} touchOnly />
                <Toggle id="bLeft" k="left" label="왼손 모드" info={info} touchOnly />
                <Toggle id="bFade" k="fade" label="버튼 투명" info={info} touchOnly />
                <Toggle id="bVib" k="vib" label="진동" info={info} touchOnly />
                {game.canFullscreen() && <button className="touch-only" id="bFull" type="button" onClick={game.fullscreen}><span>전체 화면</span><b>›</b></button>}
                <button id="bInstall" type="button" hidden={!install.shown} onClick={game.installClick}><span>앱으로 설치</span><b>›</b></button>
              </div>
              <p className="hardnote installnote" id="installNote" hidden={!install.noteShown}>{install.note}</p>
            </details>
            <details className="fold">
              <summary>이야기 {info.story.filter((c) => c.open).length}/{info.story.length}</summary>
              <div className="srgrid" id="storyList">
                {info.story.map((c) => (
                  <button key={c.key} type="button" className="srb" disabled={!c.open} onClick={() => game.readStory(c.key)}>
                    <b>{c.open ? c.label : "잠김"}</b>
                  </button>
                ))}
              </div>
            </details>
            <details className="fold">
              <summary>업적 {info.achievements.filter((a) => a.done).length}/{info.achievements.length}</summary>
              <div className="achgrid" id="achList">
                {info.achievements.map((a) => (
                  <div key={a.id} className={"ach" + (a.done ? " done" : "")}>
                    <b>{a.done ? "✓ " : ""}{a.name}</b>
                    <small>{a.desc}{a.prog && !a.done ? ` · ${a.prog}` : ""}</small>
                    {!a.done && <div className="bar"><i style={{ width: a.pct + "%" }} /></div>}
                  </div>
                ))}
              </div>
            </details>
            <details className="fold">
              <summary>기록</summary>
              <dl className="statgrid" id="statList">
                {info.stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
            </details>
            <GimmickBook levels={info.levels} />
            <details className="fold">
              <summary>조작법</summary>
              <dl className="controls touch-only">
                <dt><kbd>화면 누르기</kbd></dt><dd>누른 채로 조준하고, 떼면 후크 발사 · 가까운 들보에 자동으로 맞춰 준다</dd>
                <dt><kbd>왼쪽 스틱</kbd></dt><dd>좌우 이동·흔들기 · 위로 밀면 줄 감기, 아래로 밀면 줄 풀기</dd>
                <dt><kbd>점프</kbd></dt><dd>점프 · 매달려 있을 때는 줄을 놓고 도약</dd>
                <dt><kbd>놓기</kbd></dt><dd>줄 놓기</dd>
                <PowerHelp />
              </dl>
              <dl className="controls mouse-only">
                <dt><kbd>클릭</kbd></dt><dd>후크 발사 · 나무 들보에만 걸린다 (매달린 채 다시 클릭하면 새로 건다)</dd>
                <dt><kbd>W</kbd> <kbd>S</kbd></dt><dd>줄 감기 / 풀기 · 벽에 붙어 감으면 벽을 타고 오른다</dd>
                <dt><kbd>A</kbd> <kbd>D</kbd></dt><dd>이동 · 매달려 있을 때는 흔들기</dd>
                <dt><kbd>Space</kbd></dt><dd>점프 · 매달려 있을 때는 줄을 놓고 도약</dd>
                <dt><kbd>우클릭</kbd> <kbd>Q</kbd></dt><dd>줄 놓기</dd>
                <dt><kbd>R</kbd> <kbd>M</kbd></dt><dd>재시작 · 소리 켜기/끄기</dd>
                <PowerHelp />
              </dl>
            </details>
          </>
        )}
      </div>
      <nav className="tabbar" aria-label="메뉴">
        {TABS.map(([k, ic, n]) => (
          <button key={k} type="button" id={"tab-" + k} className={tab === k ? "on" : ""} aria-current={tab === k ? "page" : undefined} onClick={() => go(k)}>
            <i aria-hidden="true">{ic}</i><span>{n}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

// 스타일링: pick the scarf, 서리's outfit and the hook head, with a live preview.
function StyleRow({ title, items, pick, kind }) {
  const cur = items.find((x) => x.on);
  return (
    <div className="stylerow">
      <h3>{title} <small>{cur ? cur.name : ""}{cur && cur.desc ? " · " + cur.desc : ""}</small></h3>
      <div className="stylechips" role="radiogroup" aria-label={title}>
        {items.map((x) => (
          <button key={x.i} type="button" id={`st-${kind}-${x.i}`} role="radio" aria-checked={x.on} className={"stylechip" + (x.on ? " on" : "")} disabled={x.locked} onClick={() => pick(x.i)} title={x.locked ? `${x.name} · ${x.cond}에 열림` : x.name}>
            {kind === "scarf"
              ? <i className={"dot" + (x.color === "rainbow" ? " rainbow" : "")} style={{ background: x.color !== "rainbow" ? x.color : undefined }} aria-hidden="true" />
              : <StyleIcon kind={kind} i={x.i} />}
            <b>{x.locked ? "🔒" : x.name}</b>
            {x.locked && <small>{x.cond}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}
function StyleIcon({ kind, i }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) game.drawStyleIcon(ref.current, kind, i); });
  return <canvas ref={ref} className="icon" aria-hidden="true" />;
}
function Styling({ style, shown }) {
  const cvRef = useRef(null);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const cv = cvRef.current;
    if (!shown || !open || !cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(cv.clientWidth * dpr); cv.height = Math.round(cv.clientHeight * dpr);
    let id = 0;
    const frame = (ms) => { game.drawStylePreview(cv, ms / 1000); id = requestAnimationFrame(frame); };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [shown, open]);
  return (
    <details className="fold" id="styling" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>스타일링</summary>
      <canvas ref={cvRef} className="stylepreview" id="stylePreview" aria-label="미리 보기" />
      <StyleRow title="스카프" kind="scarf" items={style.scarves} pick={game.setScarf} />
      <StyleRow title="서리" kind="body" items={style.bodies} pick={game.setBody} />
      <StyleRow title="후크" kind="hook" items={style.hooks} pick={game.setHook} />
    </details>
  );
}

function ModeCard({ id, icon, title, sub, desc, onClick, cls = "" }) {
  return (
    <button type="button" id={id} className={"card " + cls} onClick={onClick}>
      <i aria-hidden="true">{icon}</i>
      <span><b>{title}</b><small className="sub">{sub}</small><small>{desc}</small></span>
    </button>
  );
}

function HardNote({ info }) {
  if (!info.hard) return null;
  return (
    <details className="hardnote" id="hardNote">
      <summary>{info.master ? "마스터 모드에서 달라지는 것" : "하드 모드에서 달라지는 것"}</summary>
      {info.master && (
        <ul id="masterNote">
          <li>등불 하나만 든 어둠 · 내 주변만 보인다</li>
          <li>경비가 거의 즉시 알아채고 더 멀리 본다 · 순찰이 훨씬 빠르다</li>
          <li>금 간 들보가 순식간에 무너진다 · 조준선이 보이지 않는다 (PC)</li>
        </ul>
      )}
      <ul>
        <li>체크포인트 깃발이 없다 · 죽으면 막 처음부터</li>
        <li>파워업이 나오지 않는다 · 꼭 필요한 막은 예외</li>
        <li>시야가 어둡고 좁다 · 경비가 넓게 보고 빨리 알아챈다</li>
        <li>기록은 난이도마다 따로 남는다</li>
      </ul>
    </details>
  );
}

function PowerHelp() {
  return (
    <>
      <dt><kbd style={{ color: "#b48cf0" }}>▲</kbd> <kbd style={{ color: "#9fe0ff" }}>〰</kbd> <kbd style={{ color: "#ffd47a" }}>◆</kbd></dt>
      <dd>파워업 · 보라 망토는 8초 투명, 하늘색 신발은 12초 2단 점프, 금색 부적은 죽음을 한 번 막아 준다</dd>
      <dt><kbd style={{ color: "#ffd47a" }}>●</kbd> <kbd style={{ color: "#e65a1e" }}>불길</kbd></dt>
      <dd>맵 형식 · 금화 맵은 금화를 모두 모아야 출구가 열리고, 추격 맵은 왼쪽에서 다가오는 불길에 닿기 전에 출구로 가야 한다</dd>
      <dt><kbd style={{ color: "#ff8c3c" }}>▥</kbd></dt>
      <dd>화염 분출구 · 바닥 쇠창살에서 주기적으로 불기둥이 솟는다. 창살이 깜빡이면 곧 솟으니, 꺼진 틈에 지나가라</dd>
      <dt><kbd style={{ color: "#fff1b8" }}>◭</kbd></dt>
      <dd>탐조등 · 매달린 등불이 좌우로 빛줄기를 흔든다. 빛 안에 잠깐만 머물러도 들킨다. 지붕과 벽 그늘에 숨거나 망토를 써라</dd>
      <dt><kbd style={{ color: "#8a96b4" }}>▤</kbd></dt>
      <dd>무너지는 바닥 · 금 간 돌바닥은 딛자마자 무너져 내린다. 멈추지 말고 건너라. 무너진 바닥은 잠시 뒤 다시 생긴다</dd>
      <dt><kbd style={{ color: "#c9a45a" }}>»</kbd></dt>
      <dd>흐르는 바닥 · 올라서면 화살표 쪽으로 실려 간다. 같은 쪽으로 달리면 빨라지고, 거슬러 달리면 느려진다. 그 위에서는 멈춰 설 수 없다</dd>
      <dt><kbd style={{ color: "#8a8796" }}>▼</kbd></dt>
      <dd>돌절구 · 천장에 매달린 돌덩이가 흔들리다 바닥까지 내리꽂힌다. 위로 다 올라가 멈춰 있을 때 그 밑을 지나라</dd>
      <dt><kbd style={{ color: "#e0b45a" }}>▬</kbd></dt>
      <dd>깜빡이는 발판 · 금빛 발판과 청록 발판이 번갈아 나타났다 사라진다. 사라지기 직전에 깜빡이니, 그 전에 건너라</dd>
      <dt><kbd style={{ color: "#c9b48a" }}>➶</kbd></dt>
      <dd>화살 함정 · 벽 구멍에서 2초마다 화살이 날아온다. 구멍이 빛나면 곧 쏜다. 화살은 허리 높이로 날아오니 뛰어넘거나 사이를 지나라</dd>
      <dt><kbd style={{ color: "#c4cad8" }}>✲</kbd></dt>
      <dd>톱날 · 홈을 따라 오가는 톱날에 닿으면 베인다. 옆으로 오가는 톱날은 뛰어넘고, 위아래로 오가는 톱날은 올라간 틈에 지나라</dd>
      <dt><kbd style={{ color: "#8b6a4c" }}>▭</kbd></dt>
      <dd>움직이는 발판 · 나무 발판이 홈을 따라 옆으로, 또는 위아래로 오간다. 올라타면 함께 실려 가니, 가까이 왔을 때 올라타고 반대편에서 내려라</dd>
      <dt><kbd style={{ color: "#bedcf0" }}>≫</kbd></dt>
      <dd>옆바람 · 바람골에서는 몇 초마다 거센 옆바람이 분다. 바람을 거슬러서는 걸을 수 없고, 등지고 뛰면 훨씬 멀리 날아간다. 줄무늬가 짙어지면 곧 분다</dd>
      <dt><kbd style={{ color: "#cfefff" }}>▾</kbd></dt>
      <dd>고드름 · 천장의 고드름은 그 밑을 지나면 흔들리다 떨어진다. 멈추지 말고 달려 지나면 뒤에 떨어진다. 깨진 고드름은 잠시 뒤 다시 자란다</dd>
      <dt><kbd style={{ color: "#e8f0f8" }}>▔</kbd></dt>
      <dd>눈더미 · 깊은 눈 위에서는 절반 빠르기로만 걸을 수 있고, 뛰어도 낮게밖에 오르지 못한다. 박자를 잴 때 느린 걸음을 셈에 넣어라</dd>
      <dt><kbd style={{ color: "#c9a45a" }}>≡</kbd></dt>
      <dd>삐걱이는 마루 · 밟으면 삐걱 소리가 나서 가까운 경비가 모두 소리 쪽으로 돌아본다. 경비 근처의 마루는 뛰어넘어라</dd>
      <dt><kbd style={{ color: "#e0b45a" }}>🔔</kbd></dt>
      <dd>종 · 갈고리로 종을 치면 가까운 경비가 모두 종 쪽으로 돌아본다. 이쪽을 보는 경비 너머의 종을 쳐서 등을 돌리게 하라</dd>
      <dt><kbd style={{ color: "#3e7048" }}>✿</kbd></dt>
      <dd>덤불 · 덤불 속에 서 있으면 경비도 탐조등도 보지 못하고, 경비가 바로 옆을 지나가도 모른다. 지나간 뒤 등 뒤로 나서라</dd>
      <dt><kbd style={{ color: "#8b6a4c" }}>☷</kbd></dt>
      <dd>사다리 · 사다리에서 위·아래를 누르면 붙잡고 오르내린다. 붙잡은 동안은 떨어지지 않고, 점프하면 놓는다. 꼭대기에서 옆으로 나서라</dd>
      <dt><kbd style={{ color: "#e0b45a" }}>⏱</kbd></dt>
      <dd>시한문 · 누름판을 밟으면 쇠창살 문이 5초 동안 열린다. 문 위의 막대가 줄어들기 전에 지나라. 누름판에 상자를 올려 두면 계속 열려 있다</dd>
      <dt><kbd style={{ color: "#8b8f9c" }}>▦</kbd></dt>
      <dd>금 간 벽 · 갈고리가 박히지 않지만, 두 번 치면 그 줄의 금 간 돌이 모두 무너진다. 무너지는 소리에 일곱 걸음 안의 경비가 그쪽을 돌아본다</dd>
      <dt><kbd style={{ color: "#c9a45a" }}>⛓</kbd></dt>
      <dd>도르래 · 머리 위 줄에 매달린 도르래에 갈고리를 걸면 줄 끝까지 굴러가며 너를 싣고 간다. 줄을 감아 높이 매달려라. 놓으면 도르래는 잠시 뒤 제자리로 돌아온다</dd>
      <dt><kbd style={{ color: "#9fd07a" }}>☁</kbd></dt>
      <dd>독안개 · 안개 속에서는 경비도 탐조등도 너를 보지 못한다. 대신 숨을 참아야 해서 머리 위 막대가 다 줄면 쓰러진다. 안개 밖에 나오면 숨이 돌아온다</dd>
      <dt><kbd style={{ color: "#e8c15a" }}>!</kbd></dt>
      <dd>막의 규칙 · 541막부터는 막마다 규칙이 붙기도 한다. <b>불살</b>: 경비를 하나라도 해치면 실패하고, 경비를 남겨 둬도 출구가 열린다. <b>갈고리 N번</b>: 정해진 횟수만 던질 수 있다(빗나가도 한 번). <b>제한 시간</b>: 시간 안에 출구에 닿아야 한다. 규칙은 화면 위 표시에 늘 떠 있다</dd>
      <dt><kbd style={{ color: "#e8c15a" }}>◆</kbd></dt>
      <dd>표적 · 금빛 마름모와 띠를 두른 경비가 표적이다. 표적만 처치하면 출구가 열리고, 다른 경비를 해치면 실패한다. 갈고리로 등을 쳐도 처치된다</dd>
      <dt><kbd style={{ color: "#e8d8a8" }}>✉</kbd></dt>
      <dd>문서 · 깊은 곳의 문서를 손에 넣어야 출구가 열린다. 집는 순간 등 뒤에서 불길이 번지니, 왔던 길로 쉬지 말고 달려라</dd>
      <dt><kbd style={{ color: "#d0583f" }}>!!</kbd></dt>
      <dd>추적자 · 붉은 띠의 경비. 이쪽저쪽을 둘러보다 너를 보면 바로 죽이지 않고 소리치며 달려온다. 너보다 느리고 사다리, 구덩이, 허공, 닫힌 문을 건너지 못한다. 숨거나 시야에서 벗어나면 두리번거리다(?) 포기한다. 정면으로 부딪히면 끝, 등 뒤나 머리 위에서는 처치할 수 있다</dd>
      <dt><kbd style={{ color: "#8fc4e8" }}>≈</kbd></dt>
      <dd>물 · 물에 들어가면 헤엄친다. 위·아래로 헤엄치고, 가만히 있으면 천천히 가라앉는다. 물 위에서 위(또는 점프)를 누르면 뭍으로 뛰어오른다. 머리까지 잠기면 경비도 탐조등도 보지 못하지만 숨은 8초뿐이다. 경비와 추적자는 물에 들어오지 못한다</dd>
      <dt><kbd style={{ color: "#e8c15a" }}>♛</kbd></dt>
      <dd>백야후 · 600막을 지키는 적. 추적자처럼 움직이지만 세 번 쓰러뜨려야 하고, 맞을 때마다 다음 자리로 물러난다. 머리 위는 보지 못한다</dd>
      <dt><kbd style={{ color: "#c9a45a" }}>☺</kbd></dt>
      <dd>구출 · 갇힌 사람에게 닿으면 풀려나 네가 지나간 길을 한 박자 늦게 그대로 따라온다. 경비가 동행자를 봐도 들킨다. 덤불과 안개는 동행자도 숨겨 준다. 구해야 출구가 열린다</dd>
    </>
  );
}

// Re-render only when this component's own props change, not on every HUD tick.
export default memo(Menu);

// Every trap and device in the game, with the stage where it first turns up (found by scanning the maps).
const GIMMICKS = [
  ["#", "나무 들보", "갈고리가 걸린다. 매달려 흔들고, 줄을 감아 오르고, 놓으며 날아간다"],
  ["YU", "잠든 경비", "한쪽만 본다. 등 뒤로 다가가 덮쳐라"],
  ["S", "스위치", "갈고리로 치면 붉은 문과 청록 문이 뒤바뀐다"],
  ["C", "썩은 들보", "갈고리를 걸면 곧 부러지고, 잠시 뒤 다시 자란다"],
  ["K", "열쇠와 잠긴 문", "열쇠를 주워야 잠긴 문이 열린다"],
  ["B", "상자", "갈고리로 끌어 옮기고, 발판 위에 올려 셔터를 연다"],
  ["o", "금화", "모두 주워야 출구가 열린다"],
  ["T", "순찰병", "오가며 앞을 살핀다. 위에서 떨어지거나 등 뒤에서 덮쳐라"],
  ["V", "파수꾼", "제자리에서 주기적으로 돌아선다. 등을 보일 때 쳐라"],
  ["O", "순간이동 문", "같은 글자의 다른 문으로 이어진다"],
  ["I", "얼음", "미끄러워서 늦게 서고 늦게 멈춘다"],
  ["J", "용수철", "밟으면 높이 솟구친다"],
  ["W", "기류", "올라타면 위로 떠오른다"],
  ["F", "깃발", "닿으면 그 자리에서 다시 시작한다"],
  ["*+$", "비약", "그림자 망토, 바람 장화, 수호 부적"],
  ["A", "불기둥", "박자에 맞춰 불길이 솟는다"],
  ["L", "탐조등", "빛줄기에 오래 머물면 들킨다. 처마 그늘에 숨거나, 갈고리로 쳐서 6초 동안 꺼라"],
  ["N", "무너지는 바닥", "딛으면 곧 무너지고 잠시 뒤 다시 생긴다"],
  ["<>", "흐르는 바닥", "올라서면 실려 가고, 그 위에서는 멈출 수 없다"],
  ["M", "돌절구", "천장에서 바닥까지 내리꽂힌다. 올라가 멈춘 틈에 지나라"],
  ["Zz", "깜빡이는 발판", "금빛과 청록 발판이 번갈아 나타난다"],
  ["Rr", "화살 함정", "벽 구멍에서 2초마다 화살이 날아온다"],
  ["n", "술통 굴림대", "3초마다 술통이 바닥을 따라 굴러온다. 뛰어넘어라"],
  ["@%", "톱날", "홈을 따라 오간다. 뛰어넘거나 올라간 틈에 지나라"],
  ["=|", "움직이는 발판", "올라타면 실려 간다. 끝에 멈췄을 때 타고 내려라"],
  ["{}", "옆바람", "거슬러 걸을 수 없고, 등지고 뛰면 멀리 난다"],
  ["v", "고드름", "밑을 지나면 떨어진다. 멈추지 마라"],
  ["~", "눈더미", "걸음은 절반, 점프는 낮게"],
  [";", "삐걱이는 마루", "밟으면 가까운 경비가 모두 돌아본다"],
  ["&", "종", "갈고리로 치면 가까운 경비가 종 쪽을 본다"],
  ["b", "덤불", "숨어 있으면 경비도 탐조등도 보지 못한다"],
  ["l", "사다리", "위·아래로 붙잡고 오르내린다. 점프하면 놓는다"],
  ["p", "시한문", "누름판을 밟으면 쇠창살 문이 5초 동안 열린다"],
  ["w", "금 간 벽", "갈고리로 두 번 치면 무너진다. 소리에 경비가 돌아본다"],
  ["uy", "도르래", "갈고리를 걸면 줄 끝까지 굴러가며 너를 싣고 간다"],
  ["f", "독안개", "안개 속에서는 보이지 않지만, 숨을 오래 참을 수 없다"],
  ["kq", "표적", "금빛 표식의 표적만 처치하라. 다른 자를 해치면 실패"],
  ["j", "문서", "집는 순간 불길이 번진다. 왔던 길로 달려라"],
  ["h", "구출", "풀려난 사람이 네 발자국을 따라온다. 경비 눈에 띄면 안 된다"],
  ["ma", "추적자", "보면 쫓아온다. 사다리와 구덩이는 건너지 못한다"],
  ["e", "물", "헤엄쳐 건넌다. 잠수하면 숨지만 숨이 모자란다"],
  ["0", "백야후", "세 번 위에서 덮쳐야 쓰러진다. 맞을 때마다 물러난다"],
];
let firstSeen = null;
function gimmickFirsts() {
  if (firstSeen) return firstSeen;
  firstSeen = GIMMICKS.map(([chars]) => LEVELS.findIndex((lv) => lv.map.some((row) => [...chars].some((c) => row.includes(c)))));
  const chase = LEVELS.findIndex((lv) => lv.chase);
  firstSeen.chase = chase;
  return firstSeen;
}
function GimmickBook({ levels }) {
  const firsts = gimmickFirsts();
  const rows = GIMMICKS.map(([, name, desc], k) => ({ name, desc, first: firsts[k] })).filter((r) => r.first >= 0);
  if (firsts.chase >= 0) rows.push({ name: "불길 추격", desc: "왼쪽에서 불길이 쫓아온다. 멈추지 말고 달려라", first: firsts.chase });
  rows.sort((a, b) => a.first - b.first);
  const open = (r) => levels[r.first] && !levels[r.first].locked;
  return (
    <details className="fold">
      <summary>기믹 도감 {rows.filter(open).length}/{rows.length}</summary>
      <div className="achgrid" id="gimmickList">
        {rows.map((r) => (
          <div key={r.name} className={"ach" + (open(r) ? " done" : "")}>
            <b>{open(r) ? r.name : "???"} · {r.first + 1}막</b>
            <small>{open(r) ? r.desc : `${r.first + 1}막에 이르면 알게 된다`}</small>
            {open(r) && <button type="button" className="srb" onClick={() => game.playLevel(r.first)}>{r.first + 1}막 해 보기</button>}
          </div>
        ))}
      </div>
    </details>
  );
}
