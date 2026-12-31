import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Volume2,
  VolumeX,
  CircleHelp,
  LogOut,
  X,
  Layers,
  Box,
} from "lucide-react";
import "@fontsource/fredoka/latin-700.css";
import "@fontsource/nunito/latin-800.css";
import Board from "./Board";
import {
  requestPlay,
  resolveRoll,
  cpu,
  start,
  forcedMove,
  AUTO_MOVE_MS,
} from "./game";
import { unlock } from "./audio";
import {
  prepareSounds,
  playSound,
  stopSounds,
  setSoundsEnabled,
} from "./sounds";
import { Lobby, saveKey, onlineSaveKey } from "./Lobby";
import { Dice, splat, clearThrows } from "./effects";
import { Match, Stats } from "./Match";
import { Speakers } from "./Voice";
import { useOnline } from "./online";
import "./style.css";

const preview = Array.from({ length: 7 }, (_, n) => start(n));
const invite = new URLSearchParams(location.search).get("room") || "";
function Sky() {
  return (
    <div className="sky" aria-hidden="true">
      {Array.from({ length: 82 }, (_, i) => (
        <span
          key={i}
          style={{
            left: ((i * 137.51) % 100) + "%",
            top: ((i * i * 1.61) % 100) + "%",
            opacity: 0.18 + (i % 5) * 0.12,
            fontSize: 8 + (i % 4) * 5,
          }}
        >
          {i % 6 ? "•" : "✦"}
        </span>
      ))}
      <div className="planet" />
      <div className="moon" />
    </div>
  );
}
function App() {
  const [config, setConfig] = useState({
    n: 4,
    mode: invite ? "join" : "bot",
    goal: 4,
    code: invite,
    avatar: Number(localStorage.ludoFace) || 0,
  });
  const [room, setRoom] = useState(null),
    [dialog, setDialog] = useState(""),
    [flat, setFlat] = useState(false);
  const [sound, setSound] = useState(localStorage.ludoMuted !== "yes");
  const [msg, setMsg] = useState("");
  const messageTimer = useRef(),
    prior = useRef();
  const g = room?.g,
    online = room?.code,
    ended = g?.winner != null;
  const my = room?.shared || g?.turn === room?.i;
  const forced = forcedMove(g);
  function toast(message) {
    clearTimeout(messageTimer.current);
    setMsg(message);
    messageTimer.current = setTimeout(() => setMsg(""), 2800);
  }
  const connection = useOnline({
    setRoom,
    toast,
    onThrow: splat,
    onJoin() {
      playSound("joined");
    },
    onDrop(code) {
      setConfig((c) => ({ ...c, mode: "join", code }));
      reset();
    },
  });
  function reset() {
    setRoom(null);
    setFlat(false);
    setDialog("");
    clearThrows();
    stopSounds();
  }
  function leave() {
    localStorage.removeItem(onlineSaveKey);
    localStorage.removeItem("ludo.lastRoom");
    connection.leave();
    reset();
  }
  function play(k) {
    if (online) return connection.send("play", { k, revision: room.revision });
    const next = structuredClone(g);
    if (requestPlay(next, k)) setRoom({ ...room, g: next });
  }
  function rematch() {
    if (online) return connection.send("start");
    setRoom({ ...room, g: start(room.n, room.goal) });
  }
  useEffect(() => {
    if (!g || online) return;
    try {
      if (ended) localStorage.removeItem(saveKey);
      else localStorage.setItem(saveKey, JSON.stringify(room));
    } catch {
      toast("Storage unavailable. Local progress won’t be saved.");
    }
    if (g.rollEndsAt) {
      const timer = setTimeout(
        () => {
          const next = structuredClone(g);
          resolveRoll(next);
          setRoom({ ...room, g: next });
        },
        Math.max(0, g.rollEndsAt - Date.now()),
      );
      return () => clearTimeout(timer);
    }
    if ((!my || forced !== null) && !ended && !dialog) {
      const timer = setTimeout(
        () => play(forced ?? cpu(g)),
        forced !== null ? AUTO_MOVE_MS : 950,
      );
      return () => clearTimeout(timer);
    }
  }, [g, dialog]);

  useEffect(() => {
    try {
      if (room?.code && room?.g?.winner == null)
        localStorage.setItem(
          onlineSaveKey,
          JSON.stringify({
            code: room.code,
            n: room.n,
            goal: room.goal,
            i: room.i,
          }),
        );
      else if (room?.code && room?.g?.winner != null)
        localStorage.removeItem(onlineSaveKey);
    } catch {}
  }, [room?.code, room?.n, room?.goal, room?.i, room?.g?.winner]);

  useEffect(() => {
    if (room?.code) localStorage.setItem("ludo.lastRoom", room.code);
  }, [room?.code]);

  useEffect(() => {
    if (room || !invite) return;
    const saved = readOnlineSave();
    const token =
      localStorage.getItem("room-" + invite) ||
      sessionStorage.getItem("room-" + invite);
    if (saved?.code !== invite || !token) return;
    connection.connect({
      type: "resume",
      code: invite,
      name: localStorage.nickname || "Player 1",
      face: Number(localStorage.ludoFace) || 0,
    });
  }, []);
  useEffect(() => setSoundsEnabled(sound), [sound]);
  useEffect(() => {
    const before = prior.current;
    prior.current = g;
    if (!sound || !g || !before) return;
    if (g.rollEndsAt) {
      if (!before.rollEndsAt) playSound("dice");
      return;
    }
    if (g.count === 0) {
      if (before?.count) stopSounds();
      return;
    }
    // State snapshots also arrive for mic changes and reconnects. Only
    // newly rolled dice or a freshly resolved move should trigger a clip.
    if (ended && before.winner === null) playSound("victory");
    else if (before.die && !g.die) {
      if (g.event === "Captured!") playSound("capture");
      else if (g.event === "Home!") playSound("home");
    }
  }, [g, sound]);
  useEffect(() => {
    function escape(e) {
      if (e.key === "Escape") setDialog("");
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  function enableAudio() {
    unlock();
    if (sound) prepareSounds();
  }
  return (
    <div
      onClick={enableAudio}
      onPointerDown={enableAudio}
      onKeyDown={enableAudio}
    >
      <Sky />
      <header>
        <div className="logo">
          <Dice />
          Ludo<b>Pop</b>
        </div>
        {online && <Speakers room={room} connection={connection} />}
        <nav>
          <button
            className="camera"
            title={flat ? "3D view" : "Top view"}
            onClick={() => setFlat(!flat)}
          >
            {flat ? <Box /> : <Layers />}
            <span>{flat ? "3D view" : "Top view"}</span>
          </button>
          <button
            title={sound ? "Mute game sounds" : "Enable game sounds"}
            onClick={() => {
              localStorage.ludoMuted = sound ? "yes" : "no";
              if (!sound) prepareSounds();
              setSound(!sound);
            }}
          >
            {sound ? <Volume2 /> : <VolumeX />}
          </button>
          <button title="How to play" onClick={() => setDialog("How to play")}>
            <CircleHelp />
            <span>How to play</span>
          </button>
          {room && (
            <button title="Leave game" onClick={() => setDialog("Leave game?")}>
              <LogOut />
            </button>
          )}
        </nav>
      </header>
      <main className={room ? "in-room" : "setup"}>
        <section>
          <Board
            g={g || preview[room?.n || (config.mode === "join" ? 4 : config.n)]}
            active={
              !!g &&
              my &&
              forced === null &&
              !ended &&
              !connection.recovering &&
              !dialog
            }
            onMove={play}
            flat={flat}
            room={room}
            avatar={config.avatar}
            connection={connection}
          />
        </section>
        <aside className={room ? "playing" : "lobby"}>
          {room ? (
            <Match
              room={room}
              connection={connection}
              toast={toast}
              autoMoving={forced !== null}
              play={play}
              rematch={rematch}
              stats={() => setDialog("Match stats")}
            />
          ) : (
            <Lobby
              config={config}
              setConfig={setConfig}
              join={connection.connect}
              enter={setRoom}
              busy={connection.busy}
            />
          )}
        </aside>
      </main>
      {dialog && (
        <div className="shade" onClick={() => setDialog("")}>
          <aside
            role="dialog"
            aria-label={dialog}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="close"
              title="Close"
              onClick={() => setDialog("")}
            >
              <X />
            </button>
            <h2>{dialog}</h2>
            {dialog === "Leave game?" ? (
              <>
                {!online && !ended && (
                  <p>
                    Your progress is saved on this device. Resume from the lobby
                    before starting another local or bot game.
                  </p>
                )}
                <button className="primary" onClick={leave}>
                  Leave game
                </button>
              </>
            ) : dialog === "Match stats" ? (
              g && <Stats room={room} />
            ) : (
              <>
                <p>
                  Roll a six to bring a pawn out. A single move plays
                  automatically. When you have a choice, tap a glowing pawn. If
                  you can’t move, your turn passes.
                </p>
                <p>
                  Land on rivals to send them back. Stars protect everyone on
                  that square.
                </p>
                <p>
                  Sixes, captures and finishing a pawn give another roll. Three
                  sixes in a row end your turn.
                </p>
                <p>
                  Finish by exact rolls. Get one pawn home in Sprint or all four
                  in Classic.
                </p>
                <p>
                  Choose Local to share a screen. Online, the game plays for you
                  after 30 seconds per roll or move.
                </p>
                <p>
                  Tap 🍅 to splat a rival. In Online rooms tap Unmute mic to
                  speak, then Mute mic to stop. Headphones control incoming
                  voices. A green waveform marks a speaker. Tap your mic badge
                  to toggle it, or tap another player’s badge to mute them just
                  for you.
                </p>
              </>
            )}
          </aside>
        </div>
      )}
      {msg && <output>{msg}</output>}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
