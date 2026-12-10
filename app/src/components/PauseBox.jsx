import { useEffect, useRef, memo } from "react";
import * as game from "../game/engine.js";

function PauseBox({ shown, act, muted, touch, vib }) {
  const resumeRef = useRef(null);
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => resumeRef.current && resumeRef.current.focus(), 30);
    return () => clearTimeout(t);
  }, [shown]);
  return (
    <div className="overlay" id="pauseBox" hidden={!shown}>
      <div className="panel win">
        <div className="act" id="pAct">{act}</div>
        <h2>일시정지</h2>
        <div className="row">
          <button className="primary" id="bResume" type="button" ref={resumeRef} onClick={game.resumeClick}><kbd>Esc</kbd> 계속하기</button>
          <button id="bPauseRestart" type="button" onClick={game.pauseRestartClick}>재시작</button>
          <button id="bMenu" type="button" onClick={game.showMenu}>메뉴</button>
        </div>
        {/* quick settings, so a sound or buzz can be switched off without leaving the stage */}
        <div className="pquick">
          <button type="button" id="pSound" aria-pressed={!muted} className={muted ? "" : "on"} onClick={game.soundClick}>{muted ? "🔇 소리 끔" : "🔊 소리 켬"}</button>
          {touch && <button type="button" id="pVib" aria-pressed={vib} className={vib ? "on" : ""} onClick={() => game.toggleSetting("vib")}>{vib ? "📳 진동 켬" : "📴 진동 끔"}</button>}
          <button type="button" id="pHint" onClick={game.hintAgain}>💡 힌트 다시 보기</button>
        </div>
      </div>
    </div>
  );
}

// Re-render only when this component's own props change, not on every HUD tick.
export default memo(PauseBox);
