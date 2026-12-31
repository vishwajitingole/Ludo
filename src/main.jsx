import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Settings,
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
import { Lobby, saveKey, onlineSaveKey, readOnlineSave } from "./Lobby";
import { Dice, splat, clearThrows } from "./effects";
import { Match, Stats } from "./Match";
import { Speakers } from "./Voice";
import { useOnline } from "./online";
import "./style.css";
import { Extras, remember } from "./Extras";
if ("serviceWorker" in navigator && import.meta.env.PROD)
  navigator.serviceWorker.register("/sw.js").catch(() => {});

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
  const [prefs, setPrefs] = useState(() => {
    const defaults = {
      theme: "cosmic",
      celebration: "confetti",
      item: "tomato",
    };
    try {
      return { ...defaults, ...JSON.parse(localStorage.ludoPrefs || "{}") };
    } catch {
      return defaults;
    }
  });
  function update(patch) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    localStorage.ludoPrefs = JSON.stringify(next);
  }
  const [tab, setTab] = useState("Profile");
  function panel(t) {
    setTab(t);
    setDialog("Game settings");
  }
  const [config, setConfig] = useState({
    n: 4,
    mode: invite ? "join" : "bot",
    goal: 4,
    code: invite,
    avatar: Number(localStorage.ludoFace) || 0,
  });
  const [localDeadline, setLocalDeadline] = useState(null);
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
  useEffect(() => {
    if (ended) {
      try {
        remember(room);
      } catch {
        toast("Match history storage full");
      }
    }
  }, [ended, g?.id]);
  useEffect(() => {
    if (!g || ended || !my || room.shared || g.die || g.rollEndsAt) return;
    if (prefs.vibrate) navigator.vibrate?.(80);
    if (
      prefs.notify &&
      document.hidden &&
      window.Notification?.permission === "granted"
    ) {
      navigator.serviceWorker
        ?.getRegistration()
        .then((reg) => {
          if (reg)
            return reg.showNotification("Your turn in LudoPop", {
              body: "Roll the dice",
              tag: "ludo-turn",
            });
          new Notification("Your turn in LudoPop");
        })
        .catch(() => {});
    }
  }, [g?.turn, g?.count, g?.rollEndsAt, g?.die]);
  function leave() {
    const url = new URL(location.href);
    if (url.searchParams.has("room")) {
      url.searchParams.delete("room");
      history.replaceState(history.state, "", url);
    }
    if (online) {
      const keepSeat = g && !ended;
      if (room.i >= 0 && !keepSeat && readOnlineSave()?.code === online)
        localStorage.removeItem(onlineSaveKey);
      connection.leave(keepSeat || room.i < 0 ? null : online);
    }
    reset();
  }
  function play(k) {
    if (online) return connection.send("play", { k, revision: room.revision });
    const next = structuredClone(g);
    if (requestPlay(next, k)) {
      const scores = [...(room.scores || Array(room.n).fill(0))];
      if (next.winner != null && next.rules?.tournament)
        scores[next.rules.teams ? next.winner % 2 : next.winner]++;
      setRoom({ ...room, scores, g: next });
    }
  }
  function rematch() {
    if (online) return connection.send("start");
    setRoom({
      ...room,
      scores: room.scores?.some((v) => v >= 3)
        ? Array(room.n).fill(0)
        : room.scores,
      g: start(room.n, room.goal, g.rules),
    });
  }
  useEffect(() => {
    setLocalDeadline(null);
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
    if (
      my &&
      forced === null &&
      !ended &&
      !dialog &&
      g.rules?.seconds &&
      (g.rules.seconds !== 30 || g.rules.timed)
    ) {
      setLocalDeadline(Date.now() + g.rules.seconds * 1000);
      const timer = setTimeout(() => play(cpu(g)), g.rules.seconds * 1000);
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
      if (room?.i === -1) return;
      if (room?.code && room.g && room.g.winner == null)
        localStorage.setItem(
          onlineSaveKey,
          JSON.stringify({
            code: room.code,
            n: room.n,
            goal: room.goal,
            i: room.i,
          }),
        );
      else if (
        room?.code &&
        room.g?.winner != null &&
        readOnlineSave()?.code === room.code
      )
        localStorage.removeItem(onlineSaveKey);
    } catch {}
  }, [room?.code, room?.n, room?.goal, room?.i, room?.g?.winner]);

  useEffect(() => {
    if (room || !invite) return;
    // Each room has its own seat key, even after another match was saved.
    const token =
      localStorage.getItem("room-" + invite) ||
      sessionStorage.getItem("room-" + invite);
    if (!token) return;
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
      data-theme={prefs.theme}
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
            title="Game settings"
            onClick={() => panel(online ? "Room" : "Profile")}
          >
            <Settings />
          </button>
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
              !room?.players[room.i]?.afk &&
              !connection.recovering &&
              !dialog
            }
            onMove={(k) => {
              if (!prefs.confirm || confirm("Move pawn " + (k + 1) + "?"))
                play(k);
            }}
            flat={flat}
            room={room}
            avatar={config.avatar}
            connection={connection}
          />
        </section>
        <aside className={room ? "playing" : "lobby"}>
          {room ? (
            <Match
              room={online ? room : { ...room, deadline: localDeadline }}
              connection={connection}
              toast={toast}
              autoMoving={forced !== null}
              play={play}
              rematch={rematch}
              item={prefs.item}
              celebration={prefs.celebration}
              openPanel={panel}
              stats={() => setDialog("Match stats")}
            />
          ) : (
            <Lobby
              config={{ ...config, openRules: () => panel("Rules") }}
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
            {dialog === "Game settings" ? (
              <Extras
                initial={tab}
                {...{
                  room,
                  connection,
                  config,
                  setConfig,
                  prefs,
                  update,
                  toast,
                }}
                close={() => setDialog("")}
              />
            ) : dialog === "Leave game?" ? (
              <>
                {online && room.i >= 0 && g && !ended && (
                  <p>
                    A bot will play for you. Rejoin room #{online} in this
                    browser while the match is active. Empty rooms pause for up
                    to 10 minutes.
                  </p>
                )}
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
                  after the turn timer expires. Check Rules for custom settings.
                </p>
                <p>
                  Use Throws to choose an item, then tap its icon next to a
                  player. In Online rooms tap Unmute mic to speak, then Mute mic
                  to stop. Headphones control incoming voices. A green waveform
                  marks a speaker. Tap your mic badge to toggle it, or tap
                  another player’s badge to mute them just for you.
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
