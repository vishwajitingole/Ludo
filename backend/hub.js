import { save, restore, ttl, discard } from "./store.js";
import express from "express";
import { createServer } from "node:http";
import { randomInt, randomUUID } from "node:crypto";
import { WebSocketServer } from "ws";
import {
  start,
  settings,
  throws,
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
  maxPayload: 32768,
});
const send = (s, data) => {
  if (s?.readyState === 1) s.send(JSON.stringify(data));
};
function runtime(data) {
  return {
    ...data,
    clients: Array(data.n).fill(null),
    watchers: new Set(),
    votes: [],
    messages: [],
    handoffs: [],
  };
}
function expire(r, delay = ttl) {
  clearTimeout(r.expiry);
  r.expiry = setTimeout(() => {
    rooms.delete(r.code);
    discard(r.code);
    for (const w of r.watchers) w.close(4004, "Room expired");
  }, delay).unref();
}
for (const data of restore()) {
  const r = runtime(data);
  r.players.forEach((p) =>
    Object.assign(p, {
      mic: false,
      bot: true,
      offline: true,
      takeover: null,
      afk: false,
    }),
  );
  rooms.set(r.code, r);
  expire(r, r.expires - Date.now());
}
function createRoom(n, goal, rules) {
  let code;
  do {
    code = String(randomInt(100000, 1000000));
  } while (rooms.has(code));
  const room = runtime({
    rules: settings(n, rules),
    scores: Array(n).fill(0),
    code,
    n,
    goal: goal === 1 ? 1 : 4,
    players: Array(n).fill(null),
    clients: Array(n).fill(null),
    keys: [],
    host: 0,
    g: null,
    revision: 0,
  });
  rooms.set(code, room);
  return room;
}
function publish(r) {
  const { code, n, players, g, goal, host, revision, deadline } = r;
  const remaining = deadline ? Math.max(0, deadline - Date.now()) : null;
  if (r.savedRevision !== revision) {
    save(r);
    r.savedRevision = revision;
  }
  const emit = (s, i) =>
    send(s, {
      rules: r.rules,
      scores: r.scores,
      locked: r.locked,
      votes: r.votes,
      messages: r.messages,
      watching: r.watchers.size,
      connected: r.clients.map(Boolean),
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
    });
  r.clients.forEach(emit);
  r.watchers.forEach((w) => emit(w, -1));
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
      const delay =
        forced !== null ? AUTO_MOVE_MS : bot ? 950 : r.rules.seconds * 1000;
      if (!bot && forced === null) r.deadline = Date.now() + delay;
      r.timer = setTimeout(() => {
        const p = r.players[r.g.turn];
        if (!bot && forced === null && !p.offline) {
          p.afk = true;
          p.bot = true;
          p.mic = false;
        }
        play(r, forced ?? cpu(r.g));
      }, delay);
    }
  }
  publish(r);
}
function play(r, k) {
  if (requestPlay(r.g, k)) {
    if (r.g.winner !== null && r.rules.tournament)
      r.scores[r.rules.teams ? r.g.winner % 2 : r.g.winner]++;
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
  if (!["create", "join", "resume", "watch"].includes(m.type)) return;
  let r;
  if (m.type === "create") {
    if (!Number.isInteger(m.n) || m.n < 2 || m.n > 6) return;
    r = createRoom(m.n, m.goal, m.rules);
  } else r = rooms.get(m.code);
  if (!r) return;
  if (m.type === "watch") {
    if (r.locked || r.watchers.size >= 24) return;
    r.watchers.add(s);
    publish(r);
    return { r, i: -1 };
  }
  let i = typeof m.token === "string" && m.token ? r.keys.indexOf(m.token) : -1;
  const reconnect = i >= 0;
  if (!reconnect && r.locked) return;
  if (m.recovery && !reconnect) return;
  if (!reconnect && !r.g && m.type !== "resume") i = r.players.indexOf(null);
  if (i < 0) return;
  const joining = !reconnect && !r.g && m.type === "join";
  // Ignore late events from the previous socket when a tab recovers its seat.
  const prior = r.clients[i];
  clearTimeout(r.handoffs[i]);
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
      photo:
        typeof m.photo === "string" &&
        m.photo.length < 16000 &&
        /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(m.photo)
          ? m.photo
          : null,
      face: availableFace(r.players, m.face),
    };
  } else {
    r.players[i] = {
      ...r.players[i],
      mic: false,
      bot: false,
      offline: false,
      afk: false,
      takeover: null,
    };
  }
  if (m.recovery) {
    r.keys[i] = randomUUID();
    save(r);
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
    lastChat = 0,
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
      if (!seat) {
        const room = rooms.get(msg?.code);
        const error = room?.locked
          ? "Room locked. Ask the host to unlock it."
          : msg?.recovery
            ? "Check your room and private recovery code."
            : !room
              ? "Room not found. Check the code or ask for a new invite."
              : room.g
                ? "Game started. Rejoin from the browser you used to play."
                : msg.type === "resume"
                  ? "Your lobby seat was released. Join again with the room code."
                  : "Room full. Ask the host for another room.";
        send(s, { error });
      }
      return;
    }
    const { r, i } = seat;
    if (i === -1) return;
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
    if (m.type === "ping" && Number.isFinite(m.time))
      return send(s, { pong: m.time });
    if (m.type === "back" && r.players[i].afk) {
      Object.assign(r.players[i], { bot: false, afk: false });
      if (r.g.turn === i) schedule(r);
      else publish(r);
      return;
    }
    if (m.type === "manage" && r.host === i) {
      const j = m.to;
      if (m.action === "lock") r.locked = !r.locked;
      else if (Number.isInteger(j) && j >= 0 && j < r.n && j !== i) {
        if (m.action === "transfer" && r.clients[j]) r.host = j;
        if (m.action === "kick" && r.players[j]) {
          r.votes = r.votes.filter((v) => v !== j);
          clearTimeout(r.handoffs[j]);
          r.keys[j] = null;
          const old = r.clients[j];
          r.clients[j] = null;
          old?.close(4003, "Removed");
          r.players[j] = r.g
            ? { name: "Bot " + (j + 1), face: r.players[j].face, bot: true }
            : null;
          if (r.g?.turn === j) schedule(r);
        }
        if (m.action === "bot" && !r.g && !r.players[j])
          r.players[j] = {
            bot: true,
            name: "Bot " + (j + 1),
            face: availableFace(r.players, j),
          };
      }
      save(r);
      publish(r);
      return;
    }
    if (
      m.type === "chat" &&
      typeof m.text === "string" &&
      m.text.trim() &&
      Date.now() - lastChat >= 750
    ) {
      lastChat = Date.now();
      r.messages.push({
        id: randomUUID(),
        name: r.players[i].name,
        text: m.text.trim().slice(0, 140),
      });
      r.messages = r.messages.slice(-30);
      publish(r);
      return;
    }
    if (m.type === "leave") {
      leaving = true;
      s.close();
      return;
    }
    if (m.type === "throw" || m.type === "react") {
      if (Date.now() - last < 750) return;
      const throwing = m.type === "throw";
      if (
        throwing
          ? !Number.isInteger(m.to) || !r.players[m.to] || m.to === i
          : !reactions.includes(m.reaction)
      )
        return;
      last = Date.now();
      const event = throwing
        ? {
            from: i,
            to: m.to,
            item:
              typeof m.item === "string" && Object.hasOwn(throws, m.item)
                ? m.item
                : "tomato",
          }
        : { from: i, reaction: m.reaction };
      [...r.clients, ...r.watchers].forEach((c) => send(c, event));
    }
    if (
      m.type === "mic" &&
      !r.players[i].afk &&
      !!m.on !== !!r.players[i].mic
    ) {
      r.players[i].mic = !!m.on;
      publish(r);
    }
    if (m.type === "start" && ((!r.g && r.host === i) || r.g?.winner != null)) {
      if (r.g) {
        if (!r.votes.includes(i)) r.votes.push(i);
        if (!r.clients.every((c, j) => !c || r.votes.includes(j)))
          return publish(r);
      }
      r.votes = [];
      if (r.scores.some((v) => v >= 3)) r.scores.fill(0);
      r.players.forEach((p, j) => {
        if (p?.afk && r.clients[j])
          Object.assign(p, { bot: false, afk: false });
        if (!p)
          r.players[j] = {
            name: "Bot " + (j + 1),
            face: availableFace(r.players, j),
            bot: true,
          };
      });
      r.g = start(r.n, r.goal, r.rules);
      r.revision++;
      schedule(r);
    }
    if (
      m.type === "play" &&
      !r.players[i].bot &&
      r.g?.turn === i &&
      m.revision === r.revision &&
      forcedMove(r.g) === null
    )
      play(r, m.k);
  });
  s.on("close", () => {
    if (!seat) return;
    const { r, i } = seat;
    if (i === -1) {
      r.watchers.delete(s);
      publish(r);
      return;
    }
    if (r.clients[i] !== s) return;
    r.votes = r.votes.filter((v) => v !== i);
    r.clients[i] = null;
    if (!r.g) {
      r.players[i] = null;
      r.keys[i] = null;
    } else {
      const grace = leaving || !r.clients.some(Boolean) ? 0 : 5000;
      Object.assign(r.players[i], {
        bot: !grace,
        mic: false,
        offline: true,
        takeover: grace ? Date.now() + grace : null,
      });
      if (grace)
        r.handoffs[i] = setTimeout(() => {
          Object.assign(r.players[i], { bot: true, takeover: null });
          if (r.g.turn === i) schedule(r);
          else publish(r);
        }, grace);
    }
    if (!r.clients.some(Boolean)) {
      clearTimeout(r.timer);
      r.timer = null;
      if (!r.g || r.g.winner !== null) {
        rooms.delete(r.code);
        r.watchers.forEach((w) => w.close(4004));
      } else {
        r.players.forEach((p, j) => {
          clearTimeout(r.handoffs[j]);
          Object.assign(p, { bot: true, takeover: null });
        });
        save(r);
        expire(r);
        publish(r);
      }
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
