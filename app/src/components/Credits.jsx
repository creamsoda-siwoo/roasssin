import { useEffect, useRef, memo } from "react";
import * as game from "../game/engine.js";

// End credits: the title, the makers and cast, then the player's own record of the journey, rolling up the screen.
// Tap "건너뛰기" any time; once the roll ends the closing words and the menu button stay on screen.
function Credits({ shown, credits }) {
  const btnRef = useRef(null);
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => btnRef.current && btnRef.current.focus(), 30);
    return () => clearTimeout(t);
  }, [shown, credits.n]);
  return (
    <div className="overlay credits" id="creditsBox" hidden={!shown}>
      {shown && (
        <>
          <div className="roll" key={credits.n}>
            <div className="rollin">
              <p className="cr-kicker">1000막을 모두 건넜다</p>
              <h2 className="cr-title">줄타는 자객</h2>
              <p className="cr-sub">刺客 · 서리의 이야기</p>
              {credits.sections.map(([head, ...names]) => (
                <section key={head}>
                  <h3>{head}</h3>
                  {names.map((n) => <p key={n}>{n}</p>)}
                </section>
              ))}
              <section>
                <h3>당신의 여정</h3>
                {credits.stats.map(([k, v]) => <p key={k} className="cr-stat"><span>{k}</span><b>{v}</b></p>)}
              </section>
              <section className="cr-end">
                <p>천 개의 줄을 함께 건너 주어서 고맙습니다.</p>
                <h2 className="cr-title">끝</h2>
              </section>
            </div>
          </div>
          <div className="cr-btns">
            <button className="primary" id="bCredits" type="button" ref={btnRef} onClick={game.creditsDone}>메뉴로</button>
          </div>
        </>
      )}
    </div>
  );
}

export default memo(Credits);
