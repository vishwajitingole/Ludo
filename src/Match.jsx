import React, { useState, useEffect } from "react";
import {
  BarChart3,
  Bot,
  Copy,
  Mic,
  MicOff,
  Headphones,
  HeadphoneOff,
  SmilePlus,
  Trophy,
  Zap,
  Flag,
  Clock3,
} from "lucide-react";
import { seat, colors, home, reactions } from "./game";
import { VoiceButton, micState } from "./Voice";
import { faces } from "./Lobby";
import { Dice, RollDie, splat, Celebration } from "./effects";

function Clock({ deadline }) {
  const [time, setTime] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setTime(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.min(
    30,
    Math.max(0, Math.ceil((deadline - time) / 1000)),
  );
  return (
    <small
      title="Seconds until automatic play"
      className={seconds <= 5 ? "clock urgent" : "clock"}
    >
      <Clock3 />
      {seconds}s
    </small>
  );
}
export function Stats({ room }) {
  const { g, players } = room;
  return (
    <>
      <table>
        <thead>
          <tr>
            <th>Player</th>
            <th>Rolls</th>
            <th>Sixes</th>
            <th>Taken</th>
            <th>Home</th>
          </tr>
        </thead>
        <tbody>
          {g.stats.map((s, i) => (
            <tr key={i}>
              <th>
                <span style={{ borderColor: colors[seat(i, g.n)] }}>
                  {players[i].name}
                </span>
              </th>
              <td>{s.rolls}</td>
              <td>{s.sixes}</td>
              <td>{s.captures}</td>
              <td>{home(g, i)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Recent moves</h3>
      {g.history.length === 0 && (
        <p>Moves will appear here after the first roll.</p>
      )}
      {g.history.map(({ player, detail, roll }, i) => (
        <div className="history" key={i}>
          <span>
            {faces[players[player].face]} {players[player].name}
          </span>
          <Dice value={roll} />
          {detail}
        </div>
      ))}
    </>
  );
}
function Tools({ room, connection, toast }) {
  const { listen, toggleListen, toggleMic, pending, recovering } = connection;
  const mic = room.players[room.i].mic && !recovering;
  return (
    <div className="tools">
      <button
        title="Copy invite link"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(
              location.origin + "/?room=" + room.code,
            );
            toast("Invite link copied");
          } catch {
            toast("Share room code " + room.code);
          }
        }}
      >
        #{room.code}
        <Copy />
      </button>
      <button
        className={"talk" + (mic ? " live" : "")}
        aria-pressed={!!mic}
        disabled={recovering || pending}
        title={mic ? "Mute microphone" : "Unmute microphone"}
        onClick={() => toggleMic(mic, room.i)}
      >
        {mic ? <Mic /> : <MicOff />}
        {pending ? "Connecting…" : mic ? "Mute mic" : "Unmute mic"}
      </button>
      <button
        aria-pressed={listen}
        className="hear"
        title={listen ? "Mute voice chat" : "Listen to voice chat"}
        onClick={toggleListen}
      >
        {listen ? <Headphones /> : <HeadphoneOff />}
      </button>
    </div>
  );
}
export function Match({
  room,
  connection,
  toast,
  bubble,
  play,
  autoMoving,
  rematch,
  stats,
}) {
  const { code, g, goal, players, i: me, shared, host } = room;
  const { send, recovering } = connection;
  const [chat, setChat] = useState(false);
  const [roster, setRoster] = useState(false);
  const ended = g?.winner != null;
  const my = shared || g?.turn === me;
  const waiting = !g;
  const captures = g?.stats.reduce((n, s) => n + s.captures, 0);
  const current = g && players[g.turn].name;
  const title = waiting
    ? "Waiting room"
    : ended
      ? current + " wins!"
      : my && !shared
        ? "Your turn"
        : current + "’s turn";
  const player = shared ? g.turn : me;
  function detail() {
    if (autoMoving) return "Rolled " + g.roll + " · Only one move";
    if (g.event === "No move") {
      const last = g.history[0];
      return (
        players[last.player].name + " rolled " + last.roll + " · Turn passed"
      );
    }
    if (g.event) return g.event;
    if (g.die) return my ? "Tap a glowing pawn" : "Rolled " + g.die;
    if (g.p[g.turn].every((d) => d < 0)) return "Roll a six to leave base";
    return goal === 1
      ? "Get one pawn home to win"
      : "Bring all four pawns home";
  }
  return (
    <>
      {ended && <Celebration />}
      {code && <Tools room={room} connection={connection} toast={toast} />}
      <div className="matchbar">
        <span>
          {goal === 1 ? <Zap /> : <Flag />}
          {goal === 1 ? "Sprint" : "Classic"}
        </span>
        {g && (
          <button
            className="show-roster"
            aria-expanded={roster}
            onClick={() => {
              setChat(false);
              setRoster(!roster);
            }}
          >
            Players 🍅
          </button>
        )}
        {room.deadline && !recovering && <Clock deadline={room.deadline} />}
        {g && (
          <button title="Match stats" onClick={stats}>
            <BarChart3 />
            Stats
          </button>
        )}
        {code && (
          <button
            disabled={recovering}
            aria-expanded={chat}
            title="Quick chat"
            onClick={() => {
              setRoster(false);
              setChat(!chat);
            }}
          >
            <SmilePlus />
            Chat
          </button>
        )}
      </div>
      {chat && (
        <div className="reactions">
          {reactions.map((reaction) => (
            <button
              key={reaction}
              onClick={() => {
                send("react", { reaction });
                setChat(false);
              }}
            >
              {reaction}
            </button>
          ))}
        </div>
      )}
      <h2 aria-live="polite">
        {ended && <Trophy />}
        {recovering ? "Reconnecting…" : title}
      </h2>
      <div className={"roster" + (roster ? " open" : "")}>
        {players.map((p, i) => (
          <div
            key={i}
            className={
              "player " +
              (g?.turn === i ? "active" : "") +
              (connection.speaking[i] && p?.mic ? " speaking" : "")
            }
            id={"p" + i}
            style={{ "--color": colors[seat(i, room.n)] }}
          >
            <div className="player-face">
              <strong>{p ? faces[p.face] : "＋"}</strong>
              {code && p && !p.bot && (
                <VoiceButton room={room} connection={connection} i={i} />
              )}
            </div>
            <div className="identity-text">
              <span
                title={p?.name}
                className={i === me && !shared ? "my-name" : ""}
              >
                {p?.name || "Open seat"}
                {i === me && !shared ? " (you)" : ""}
              </span>
              {i === me && !shared && <span className="self">You</span>}
              {code && p && !p.bot && (
                <em data-status={micState(connection, p, i)}>
                  {connection.mutedPlayers.has(i) &&
                  !connection.speaking[i] &&
                  p.mic
                    ? "Muted here"
                    : micState(connection, p, i)}
                </em>
              )}
            </div>
            {p?.bot && (
              <Bot className="bot-icon" aria-label="Computer player" />
            )}
            {g && (
              <small>
                {home(g, i)}/{goal}
              </small>
            )}
            {p && i !== player && (
              <button
                disabled={recovering}
                className="tomato"
                title={"Throw tomato at " + p.name}
                onClick={() => {
                  setRoster(false);
                  code ? send("throw", { to: i }) : splat(player, i, shared);
                }}
              >
                🍅
              </button>
            )}
            {bubble?.from === i && (
              <div role="status" className="bubble">
                {bubble.reaction}
              </div>
            )}
          </div>
        ))}
      </div>
      {bubble && (
        <div className="small-reaction">
          {faces[players[bubble.from]?.face]} {bubble.reaction}
        </div>
      )}
      {waiting || ended ? (
        <>
          {!code || host === me ? (
            <button className="primary" disabled={recovering} onClick={rematch}>
              {ended ? "Play again" : "Start game"}
            </button>
          ) : (
            <p>Waiting for the host…</p>
          )}
          {waiting && <p>Open seats fill with bots at start.</p>}
          {ended && (
            <p>
              {g.count} {g.count === 1 ? "roll" : "rolls"} · {captures}{" "}
              {captures === 1 ? "capture" : "captures"}
            </p>
          )}
        </>
      ) : (
        <>
          <button
            className="primary roll"
            aria-busy={!!g.rollEndsAt}
            disabled={recovering || !my || !!g.die || !!g.rollEndsAt}
            onClick={() => play()}
          >
            <RollDie value={g.roll} rolling={!!g.rollEndsAt} />
            {g.rollEndsAt
              ? "Rolling…"
              : autoMoving
                ? "Moving…"
                : my
                  ? g.die
                    ? "Pick a pawn"
                    : "Roll dice"
                  : g.die
                    ? "Choosing…"
                    : "Waiting…"}
          </button>
          <p>{detail()}</p>
        </>
      )}
    </>
  );
}
