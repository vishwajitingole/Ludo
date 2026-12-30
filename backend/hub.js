import express from "express";
import { createServer } from "node:http";
import { randomInt, randomUUID } from "node:crypto";
import { WebSocketServer } from "ws";
import {
  start,
  requestPlay,
  resolveRoll,
  cpu,
  reactions,
  forcedMove,
  AUTO_MOVE_MS,
} from "../src/game.js";

export const app = express();
const server = createServer(app),
  rooms = new Map();
export default server;
const sockets = new WebSocketServer({
  server,
  path: "/api/ludo",
  maxPayload: 4096,
});
const send = (s, data) => {
  if (s?.readyState === 1) s.send(JSON.stringify(data));
};
function createRoom(n, goal) {
  let code;
  do {
    code = String(randomInt(100000, 1000000));
  } while (rooms.has(code));
  const room = {
    code,
    n,
    goal: goal === 1 ? 1 : 4,
    players: Array(n).fill(null),
    clients: Array(n).fill(null),
    keys: [],
    host: 0,
    g: null,
    revision: 0,
  };
  rooms.set(code, room);
  return room;
}
function publish(r) {
  const { code, n, players, g, goal, host, revision, deadline } = r;
  const remaining = deadline ? Math.max(0, deadline - Date.now()) : null;
  r.clients.forEach((s, i) =>
    send(s, {
      code,
      n,
      players,
      g,
      goal,
      host,
      revision,
      remaining,
      i,
      token: r.keys[i],
    }),
  );
}
// Only turn changes and seat handovers restart the clock. Chat and mic
// updates can't be used to extend the deadline or delay a bot.
function schedule(r) {
  clearTimeout(r.timer);
  r.deadline = null;
  if (r.g && r.g.winner === null && r.clients.some(Boolean)) {
    if (r.g.rollEndsAt) {
      // A reconnect during the tumble keeps the original finish time.
      r.timer = setTimeout(
        () => {
          resolveRoll(r.g, () => randomInt(1, 7));
          r.revision++;
          schedule(r);
        },
        Math.max(0, r.g.rollEndsAt - Date.now()),
      );
    } else {
      const bot = r.players[r.g.turn].bot;
      const forced = forcedMove(r.g);
      const delay = forced !== null ? AUTO_MOVE_MS : bot ? 950 : 30000;
      if (!bot && forced === null) r.deadline = Date.now() + delay;
      r.timer = setTimeout(() => play(r, forced ?? cpu(r.g)), delay);
    }
  }
  publish(r);
}
function play(r, k) {
  if (requestPlay(r.g, k)) {
    r.revision++;
    schedule(r);
  }
}
function availableFace(players, choice) {
  let face = Number.isInteger(choice) ? Math.abs(choice % 8) : 0;
  while (players.some((player) => player?.face === face)) face = (face + 1) % 8;
  return face;
}
function attach(s, m) {
  if (!["create", "join", "resume"].includes(m.type)) return;
  let r;
  if (m.type === "create") {
    if (!Number.isInteger(m.n) || m.n < 2 || m.n > 6) return;
    r = createRoom(m.n, m.goal);
  } else r = rooms.get(m.code);
  if (!r) return;
  let i = m.token ? r.keys.indexOf(m.token) : -1;
  const reconnect = i >= 0;
  if (!reconnect && !r.g && m.type !== "resume") i = r.players.indexOf(null);
  if (i < 0) return;
  const joining = !reconnect && !r.g && m.type === "join";
  // Ignore late events from the previous socket when a tab recovers its seat.
  const prior = r.clients[i];
  r.clients[i] = s;
  prior?.close(4001, "Seat transferred");
  clearTimeout(r.expiry);
  if (!r.clients[r.host]) r.host = i;
  if (!reconnect) {
    r.keys[i] = randomUUID();
    let name =
      typeof m.name === "string" && m.name.trim()
        ? m.name.trim().slice(0, 14)
        : "Player";
    if (r.players.some((p) => p?.name === name))
      name = name.slice(0, 11) + " #" + (i + 1);
    r.players[i] = {
      name,
      face: availableFace(r.players, m.face),
    };
  } else {
    r.players[i] = { ...r.players[i], mic: false, bot: false };
  }
  if (r.g?.turn === i || !r.timer) schedule(r);
  else publish(r);
  if (joining) r.clients.forEach((c) => send(c, { joined: i }));
  return { r, i };
}
sockets.on("connection", (s, req) => {
  s.on("error", () => s.terminate());
  if (
    req.headers.origin &&
    !["http://" + req.headers.host, "https://" + req.headers.host].includes(
      req.headers.origin,
    )
  )
    return s.close();
  let seat,
    last = 0,
    voice = 0,
    leaving = false;
  s.on("message", (buf, binary) => {
    if (leaving) return;
    if (!seat) {
      if (binary) return;
      let msg;
      try {
        msg = JSON.parse(buf);
      } catch {
        return;
      }
      if (msg) seat = attach(s, msg);
      if (!seat)
        send(s, { error: "Room unavailable, full or already playing" });
      return;
    }
    const { r, i } = seat;
    if (r.clients[i] !== s) return;
    if (binary) {
      if (r.players[i].mic && buf.length === 2048 && Date.now() - voice > 30) {
        voice = Date.now();
        const packet = Buffer.concat([Buffer.from([i, 0]), buf]);
        r.clients.forEach((c) => {
          if (c && c !== s && c.readyState === 1 && c.bufferedAmount < 32768)
            c.send(packet);
        });
      }
      return;
    }
    let m;
    try {
      m = JSON.parse(buf);
    } catch {
      return;
    }
    if (!m || typeof m !== "object") return;
    if (m.type === "leave") {
      leaving = true;
      s.close();
      return;
    }
    if (m.type === "throw" || m.type === "react") {
      if (Date.now() - last < 750) return;
      const tomato = m.type === "throw";
      if (
        tomato
          ? !Number.isInteger(m.to) || !r.players[m.to] || m.to === i
          : !reactions.includes(m.reaction)
      )
        return;
      last = Date.now();
      const event = tomato
        ? { from: i, to: m.to }
        : { from: i, reaction: m.reaction };
      r.clients.forEach((c) => send(c, event));
    }
    if (m.type === "mic" && !!m.on !== !!r.players[i].mic) {
      r.players[i].mic = !!m.on;
      publish(r);
    }
    if (m.type === "start" && r.host === i && (!r.g || r.g.winner !== null)) {
      r.players.forEach((p, j) => {
        if (!p)
          r.players[j] = {
            name: "Bot " + (j + 1),
            face: availableFace(r.players, j),
            bot: true,
          };
      });
      r.g = start(r.n, r.goal);
      r.revision++;
      schedule(r);
    }
    if (
      m.type === "play" &&
      r.g?.turn === i &&
      m.revision === r.revision &&
      forcedMove(r.g) === null
    )
      play(r, m.k);
  });
  s.on("close", () => {
    if (!seat) return;
    const { r, i } = seat;
    if (r.clients[i] !== s) return;
    r.clients[i] = null;
    if (!r.g) {
      r.players[i] = null;
      r.keys[i] = null;
    } else r.players[i] = { ...r.players[i], bot: true, mic: false };
    if (!r.clients.some(Boolean)) {
      clearTimeout(r.timer);
      r.timer = null;
      if (leaving || !r.g) rooms.delete(r.code);
      else r.expiry = setTimeout(() => rooms.delete(r.code), 45000);
      return;
    }
    if (r.host === i) r.host = r.clients.findIndex(Boolean);
    if (r.g?.turn === i) schedule(r);
    else publish(r);
  });
  s.on("pong", () => (s.alive = true));
});
const heartbeat = setInterval(
  () =>
    sockets.clients.forEach((s) => {
      if (s.alive === false) s.terminate();
      else {
        s.alive = false;
        s.ping();
      }
    }),
  15000,
);
heartbeat.unref();
server.on("close", () => clearInterval(heartbeat));
