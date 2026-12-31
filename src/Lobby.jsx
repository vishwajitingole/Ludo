import React, { useState } from "react";
import {
  ArrowRight,
  Bot,
  Globe2,
  Play,
  RefreshCw,
  Users,
  Flag,
  Zap,
  History,
} from "lucide-react";
import { seat, colors, start } from "./game";
export const faces = ["🦊", "🐼", "🐯", "🐸", "🐵", "🐨", "🦁", "🐰"];
export const saveKey = "ludo.local.v1";
export const onlineSaveKey = "ludo.online.v1";
export function readSave() {
  try {
    const r = JSON.parse(localStorage.getItem(saveKey));
    if (
      r?.g?.winner === null &&
      !r.code &&
      r.players.length === r.n &&
      r.g.p.length === r.n
    )
      return r;
  } catch {}
  return null;
}
export function readOnlineSave() {
  try {
    const r = JSON.parse(localStorage.getItem(onlineSaveKey));
    if (r?.code && typeof r.code === "string") return r;
  } catch {}
  return null;
}
export function Lobby({ config, setConfig, join, enter, busy }) {
  const { n, mode, goal, code } = config;
  const change = (opts) => setConfig({ ...config, ...opts });
  const [recovery, setRecovery] = useState("");
  const [saved] = useState(readSave);
  const [onlineSaved] = useState(readOnlineSave);
  const [names, setNames] = useState([
    localStorage.nickname || "Player 1",
    "",
    "",
    "",
    "",
    "",
  ]);
  const avatar = config.avatar;
  const shared = mode === "local",
    joining = mode === "join";
  function submit(e) {
    e.preventDefault();
    const name = names[0].trim() || "Player 1";
    localStorage.nickname = name;
    localStorage.ludoFace = avatar;
    if (joining || mode === "create") {
      join({
        type: joining && recovery.trim() ? "resume" : mode,
        recovery: joining ? recovery.trim() : "",
        name,
        face: avatar,
        n,
        goal,
        code,
        rules: config.rules,
        photo: localStorage.ludoPhoto,
      });
      return;
    }
    const players = Array.from({ length: n }, (_, i) => ({
      name:
        i === 0
          ? name
          : shared
            ? names[i].trim() || "Player " + (i + 1)
            : ["", "Mochi", "Leo", "Pip", "Milo", "Kiki"][i],
      photo: i === 0 ? localStorage.ludoPhoto : null,
      face: (avatar + i) % faces.length,
      bot: !shared && i !== 0,
    }));
    enter({
      players,
      i: 0,
      n,
      goal,
      shared,
      scores: Array(n).fill(0),
      g: start(n, goal, config.rules),
    });
  }
  function player(i) {
    const number = "Player " + (i + 1);
    return (
      <div
        key={i}
        className="identity"
        style={{ "--color": colors[seat(i, n)] }}
      >
        {i === 0 ? (
          <button
            type="button"
            title="Change avatar"
            onClick={() => {
              localStorage.removeItem("ludoPhoto");
              change({ avatar: (avatar + 1) % faces.length });
            }}
          >
            {localStorage.ludoPhoto ? (
              <img
                className="portrait"
                src={localStorage.ludoPhoto}
                alt="Avatar"
              />
            ) : (
              faces[avatar]
            )}
            <RefreshCw />
          </button>
        ) : (
          <strong>{faces[(avatar + i) % faces.length]}</strong>
        )}
        <input
          id={"name" + i}
          aria-label={shared ? number : "Your name"}
          maxLength="14"
          placeholder={number}
          value={names[i]}
          onFocus={(e) => e.target.select()}
          onChange={(e) =>
            setNames(names.map((v, j) => (j === i ? e.target.value : v)))
          }
        />
      </div>
    );
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <h1>{joining ? "Join room" : "Let’s play!"}</h1>
        <div className="tabs">
          {[
            ["bot", Bot, "Vs Bots"],
            ["local", Users, "Local"],
            ["create", Globe2, "Online"],
          ].map(([id, Icon, title]) => (
            <button
              key={id}
              type="button"
              className={
                id === mode || (joining && id === "create") ? "selected" : ""
              }
              onClick={() => change({ mode: id })}
            >
              <Icon />
              {title}
            </button>
          ))}
        </div>
        {!shared && (
          <>
            <label htmlFor="name0">Your name</label>
            {player(0)}
          </>
        )}
        {joining ? (
          <>
            <label htmlFor="code">Room code</label>
            <input
              id="code"
              inputMode="numeric"
              placeholder="6-digit code"
              value={code}
              onChange={(e) =>
                change({ code: e.target.value.replace(/\D/g, "").slice(0, 6) })
              }
            />
            <details className="recover">
              <summary>Recover a seat or watch</summary>
              <input
                type="password"
                aria-label="Private recovery code"
                placeholder="Private recovery code"
                value={recovery}
                onChange={(e) => setRecovery(e.target.value)}
              />
              <button
                type="button"
                disabled={code.length !== 6}
                onClick={() => join({ type: "watch", code })}
              >
                Watch as spectator
              </button>
            </details>
          </>
        ) : (
          <>
            <label>{shared ? "Players on this device" : "Players"}</label>
            <div className="nums">
              {[2, 3, 4, 5, 6].map((i) => (
                <button
                  type="button"
                  key={i}
                  className={n === i ? "selected" : ""}
                  onClick={() => change({ n: i })}
                >
                  {i}
                </button>
              ))}
            </div>
            {shared && (
              <div className="locals">
                {Array.from({ length: n }, (_, i) => player(i))}
              </div>
            )}
            <label>
              Game mode{" "}
              <button
                type="button"
                className="rules-link"
                onClick={() => config.openRules()}
              >
                Custom rules ⚙
              </button>
            </label>
            <div className="format">
              {[
                [4, Flag, "Classic"],
                [1, Zap, "Sprint"],
              ].map(([num, Icon, title]) => (
                <button
                  type="button"
                  key={num}
                  aria-pressed={goal === num}
                  onClick={() => change({ goal: num })}
                >
                  <Icon />
                  <span>
                    {title}
                    <small>{num === 4 ? "All 4 home" : "First home"}</small>
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
        {(joining || mode === "create") && (
          <p className="voice-hint">Voice chat available · Mic starts muted</p>
        )}
        <button className="primary" disabled={joining && code.length !== 6}>
          <Play fill="currentColor" />
          {busy
            ? "Connecting…"
            : joining
              ? "Join room"
              : mode === "create"
                ? "Create room"
                : "Start game"}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => change({ mode: joining ? "create" : "join" })}
        >
          {joining ? "Create a new room" : "Join with a code"}
          <ArrowRight />
        </button>
        {onlineSaved && (
          <button
            className="resume"
            disabled={busy}
            type="button"
            onClick={() => {
              localStorage.nickname = names[0].trim() || "Player 1";
              localStorage.ludoFace = avatar;
              join({
                type: "resume",
                code: onlineSaved.code,
                name: names[0].trim() || "Player 1",
                face: avatar,
              });
            }}
          >
            <History />
            Rejoin room · #{onlineSaved.code}
          </button>
        )}
        {saved && !joining && mode !== "create" && (
          <button className="resume" type="button" onClick={() => enter(saved)}>
            <History />
            Resume {saved.shared ? "local" : "bot"} game · {saved.n} players
          </button>
        )}
      </fieldset>
    </form>
  );
}
