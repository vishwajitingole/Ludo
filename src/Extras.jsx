import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { act, start, throws, home, settings } from "./game";
import Board from "./Board";

export function mvp(g) {
  const scores = g.stats.map(
    (s, i) => home(g, i) * 5 + s.captures * 2 + (g.winner === i ? 3 : 0),
  );
  return scores.indexOf(Math.max(...scores));
}
function records() {
  try {
    return JSON.parse(localStorage.ludoRecords || "[]");
  } catch {
    return [];
  }
}
export function remember(room) {
  const { g, players, i } = room;
  if (i < 0 || !g.id || g.winner == null) return;
  const old = records();
  if (old.some((r) => r.g.id === g.id)) return;
  const record = {
    g,
    i,
    players: players.map(({ name, face, bot }) => ({ name, face, bot })),
    date: Date.now(),
  };
  localStorage.ludoRecords = JSON.stringify([record, ...old].slice(0, 40));
}
function Replay({ record, connection }) {
  const [step, setStep] = useState(0);
  const { g, players } = record;
  const frame = start(g.n, g.goal, g.rules);
  for (const [roll, k] of g.log.slice(0, step)) {
    act(frame, undefined, () => roll);
    if (k != null) act(frame, k);
  }
  const last = frame.history[0];
  return (
    <div>
      <section className="replay">
        <Board
          flat
          g={frame}
          room={{ players, g: frame, replay: true }}
          connection={connection}
        />
      </section>
      <p>
        {last
          ? players[last.player].name +
            " rolled " +
            last.roll +
            " · " +
            last.detail
          : "Starting positions"}
      </p>
      <div className="line">
        <button disabled={!step} onClick={() => setStep(step - 1)}>
          ←
        </button>
        <input
          aria-label="Replay turn"
          type="range"
          min="0"
          max={g.log.length}
          value={step}
          onChange={(e) => setStep(+e.target.value)}
        />
        <button
          disabled={step === g.log.length}
          onClick={() => setStep(step + 1)}
        >
          →
        </button>
      </div>
      <p>
        Turn {step} of {g.log.length}
      </p>
    </div>
  );
}
function Records({ connection }) {
  const [selected, select] = useState(null);
  const list = records(),
    board = new Map();
  let streak = 0;
  const won = (g, i) =>
    g.winner === i || (g.rules?.teams && g.winner % 2 === i % 2);
  while (streak < list.length && won(list[streak].g, list[streak].i)) streak++;
  for (const { players, g } of list)
    players.forEach((p, i) => {
      if (p.bot) return;
      const row = board.get(p.name) || { wins: 0, games: 0 };
      row.games++;
      if (won(g, i)) row.wins++;
      board.set(p.name, row);
    });
  if (selected)
    return (
      <>
        <button onClick={() => select(null)}>← History</button>
        <Replay record={selected} connection={connection} />
      </>
    );
  return (
    <>
      <h3>Friends leaderboard</h3>
      <p>Last 40 matches on this browser, grouped by player name.</p>
      {[...board.entries()]
        .sort((a, b) => b[1].wins - a[1].wins)
        .map(([name, row]) => (
          <div className="line" key={name}>
            {name}
            <b>
              {row.wins} wins / {row.games}
            </b>
          </div>
        ))}
      <h3>Achievements · {streak} win streak</h3>
      <p>
        {list.some(({ g, i }) => won(g, i))
          ? "🏅 First win"
          : "Win a match to earn your first medal."}{" "}
        {list.some(({ g, i }) => g.stats[i].captures >= 3) &&
          "🎯 Triple capture"}{" "}
        {streak >= 3 && "🔥 Hat trick"}{" "}
        {list.some(({ g, i }) => mvp(g) === i) && "🏆 MVP"}
      </p>
      <h3>Match history</h3>
      {list.map((r) => (
        <div key={r.g.id} className="line">
          <span>
            {new Date(r.date).toLocaleDateString()} ·{" "}
            {r.g.rules?.teams
              ? "Team " + ((r.g.winner % 2) + 1)
              : r.players[r.g.winner].name}{" "}
            won
            <br />
            MVP · {r.players[mvp(r.g)].name}
          </span>
          <button onClick={() => select(r)}>Replay</button>
        </div>
      ))}
    </>
  );
}
function Rules({ config, setConfig, room }) {
  const n = room?.n || config.n,
    r = room?.g?.rules || room?.rules || settings(n, config.rules);
  const change = (patch) =>
    setConfig((c) => ({ ...c, rules: { ...r, ...patch } }));
  return (
    <fieldset disabled={!!room}>
      <p>
        {room ? "Rules for this match" : "Choose rules before starting a game."}
      </p>
      <label>
        Turn timer
        <select
          value={r.seconds}
          onChange={(e) => change({ seconds: +e.target.value, timed: true })}
        >
          {[10, 20, 30, 60].map((v) => (
            <option key={v} value={v}>
              {v === 10 ? "Blitz · " : ""}
              {v}s
            </option>
          ))}
        </select>
      </label>
      {!room?.code && config.mode !== "create" && (
        <label>
          <input
            type="checkbox"
            checked={r.timed || r.seconds !== 30}
            onChange={(e) => change({ timed: e.target.checked, seconds: 30 })}
          />
          Timed local turns
        </label>
      )}
      <label>
        Bot skill
        <select
          value={r.difficulty}
          onChange={(e) => change({ difficulty: e.target.value })}
        >
          {["easy", "medium", "hard"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      {Object.entries({
        teams: "Teams · alternating seats (4 or 6 players)",
        safe: "Protect star squares beyond start",
        bonus: "Extra turns for sixes, captures and home",
        capture: "Require a capture before the home lane",
        tournament: "Tournament · first to 3 wins",
      }).map(([key, label]) => (
        <label key={key}>
          <input
            type="checkbox"
            disabled={key === "teams" && ![4, 6].includes(n)}
            checked={!!r[key]}
            onChange={(e) => change({ [key]: e.target.checked })}
          />
          {label}
        </label>
      ))}
      {r.capture && <p>Until you capture, pawns circle the track again.</p>}
      {r.teams && (
        <p>
          Teammates cannot capture each other. Every teammate must reach the
          goal.
        </p>
      )}
    </fieldset>
  );
}
function Room({ room, connection, toast }) {
  const [message, setMessage] = useState("");
  const { i, host, players, code, token, locked, messages } = room;
  const manage = (action, to) => connection.send("manage", { action, to });
  return (
    <>
      <h3>Room #{code}</h3>
      <p>
        {connection.ping == null ? "Connected" : connection.ping + " ms"} ·{" "}
        {room.watching} watching
      </p>
      <QRCodeSVG
        className="qr"
        value={location.origin + "/?room=" + code}
        size={144}
        marginSize={3}
      />
      <p>Scan to open the invitation.</p>
      {token && (
        <details>
          <summary>Private recovery code</summary>
          <p>
            Anyone with this key can take your seat. On another device open Join
            room, then Recover a seat. The key changes after transfer.
          </p>
          <code>{token}</code>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(token);
                toast("Private code copied");
              } catch {
                toast("Select the code to copy it");
              }
            }}
          >
            Copy private code
          </button>
        </details>
      )}
      <h3>Players</h3>
      {i === host && (
        <button onClick={() => manage("lock")}>
          {locked ? "Unlock room" : "Lock room"}
        </button>
      )}
      {players.map((p, j) => (
        <div key={j} className="line">
          <span>
            {p?.name || "Open"} {j === host ? "♛" : ""}{" "}
            {p?.offline ? "Offline" : p?.bot ? "Bot" : ""}
          </span>
          {i === host && i !== j && (
            <>
              {room.connected[j] && (
                <button
                  onClick={() => {
                    if (confirm("Make " + p.name + " host?"))
                      manage("transfer", j);
                  }}
                >
                  Host
                </button>
              )}
              <button
                onClick={() => {
                  if (!p || confirm("Remove " + p.name + " from this room?"))
                    manage(p ? "kick" : "bot", j);
                }}
              >
                {p ? "Remove" : "Add bot"}
              </button>
            </>
          )}
        </div>
      ))}
      <h3>Room chat</h3>
      <div className="messages">
        {[...messages].reverse().map((m, j) => (
          <p key={j}>
            <b>{m.name}</b> {m.text}
          </p>
        ))}
      </div>
      {i >= 0 && (
        <form
          className="line"
          onSubmit={(e) => {
            e.preventDefault();
            if (message.trim()) {
              connection.send("chat", { text: message });
              setMessage("");
            }
          }}
        >
          <input
            placeholder="Message everyone"
            maxLength={140}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <button>Send</button>
        </form>
      )}
    </>
  );
}
export function Extras({
  initial,
  room,
  connection,
  config,
  setConfig,
  prefs,
  update,
  toast,
  close,
}) {
  const [tab, setTab] = useState(initial);
  const [photo, setPhoto] = useState(localStorage.ludoPhoto);
  async function upload(file) {
    if (!file) return;
    try {
      const image = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 80;
      const size = Math.min(image.width, image.height);
      canvas
        .getContext("2d")
        .drawImage(
          image,
          (image.width - size) / 2,
          (image.height - size) / 2,
          size,
          size,
          0,
          0,
          80,
          80,
        );
      image.close();
      localStorage.ludoPhoto = canvas.toDataURL("image/jpeg", 0.76);
      setPhoto(localStorage.ludoPhoto);
    } catch {
      toast("Choose a valid image");
    }
  }
  return (
    <div className="extras-panel">
      <div className="panel-tabs">
        {[
          ...(room?.code ? ["Room"] : []),
          ...(room ? ["Throws"] : []),
          "Rules",
          "Profile",
          "History",
        ].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === "Room" && room?.code && (
        <Room {...{ room, connection, toast }} />
      )}
      {tab === "Rules" && <Rules {...{ room, config, setConfig }} />}
      {tab === "History" && <Records connection={connection} />}
      {tab === "Throws" && (
        <>
          <p>
            Choose a throw, then tap its icon beside a player. 🎯 marks the last
            player who captured you.
          </p>
          <div className="throw-grid">
            {Object.entries(throws).map(([key, icon]) => (
              <button
                key={key}
                aria-pressed={prefs.item === key}
                onClick={() => {
                  update({ item: key });
                  close();
                }}
              >
                <span>{icon}</span>
                {key === "water" ? "Water balloon" : key}
              </button>
            ))}
          </div>
        </>
      )}
      {tab === "Profile" && (
        <>
          <h3>{localStorage.nickname || "Player 1"}</h3>
          {photo && (
            <button
              onClick={() => {
                localStorage.removeItem("ludoPhoto");
                setPhoto(null);
              }}
            >
              <img className="portrait" src={photo} alt="Avatar" />
              Remove photo
            </button>
          )}
          <label>
            Photo for future games
            <input
              type="file"
              accept="image/*"
              onChange={(e) => upload(e.target.files[0])}
            />
          </label>
          <p>Your photo is visible to everyone in your room.</p>
          {Object.entries({
            theme: ["cosmic", "midnight", "sunset", "forest"],
            celebration: ["confetti", "fireworks", "off"],
          }).map(([key, options]) => (
            <label key={key}>
              {key}
              <select
                value={prefs[key]}
                onChange={(e) => update({ [key]: e.target.value })}
              >
                {options.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
          ))}
          {Object.entries({
            confirm: "Confirm pawn moves",
            vibrate: "Vibrate on your turn",
            notify: "Notify me when the tab is hidden",
          }).map(([key, title]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={!!prefs[key]}
                onChange={async (e) => {
                  const on = e.target.checked;
                  if (
                    on &&
                    key === "notify" &&
                    (!window.Notification ||
                      (await Notification.requestPermission()) !== "granted")
                  )
                    return toast("Turn notifications unavailable");
                  if (on && key === "vibrate" && !navigator.vibrate)
                    return toast("Vibration unavailable");
                  update({ [key]: on });
                }}
              />
              {title}
            </label>
          ))}
        </>
      )}
    </div>
  );
}
