import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { start, finish } from "./src/game.js";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
const dir = mkdtempSync(join(tmpdir(), "ludo-"));
let child, url;
async function boot() {
  child = spawn(process.execPath, ["local.js"], {
    env: { ...process.env, LUDO_DATA: dir, PORT: 0 },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const [line] = await once(child.stdout, "data");
  url =
    "ws://127.0.0.1:" + line.toString().trim().split(" ").at(-1) + "/api/ludo";
}
async function connect() {
  const socket = new WebSocket(url);
  await once(socket, "open");
  return socket;
}
function request(socket, data, accept = () => true) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Timed out on " + data.type)),
      14000,
    );
    function receive(buf) {
      const msg = JSON.parse(buf);
      if (!accept(msg)) return;
      socket.off("message", receive);
      clearTimeout(timer);
      resolve(msg);
    }
    socket.on("message", receive);
    socket.send(JSON.stringify(data));
  });
}
try {
  // A one-move sprint fixture exercises scoring and rematches without random rolls.
  const fixture = start(2, 1, { seconds: 10, tournament: true });
  fixture.p[0][0] = finish(2) - 1;
  fixture.die = fixture.roll = 1;
  fixture.p[0][1] = 4;
  writeFileSync(
    join(dir, "123456.json"),
    JSON.stringify({
      code: "123456",
      n: 2,
      goal: 1,
      players: [
        { name: "A", face: 0 },
        { name: "B", face: 1 },
      ],
      keys: ["one", "two"],
      host: 0,
      g: fixture,
      revision: 1,
      rules: fixture.rules,
      scores: [2, 0],
      expires: Date.now() + 60000,
    }),
  );
  await boot();
  const a = await connect(),
    b = await connect();
  await request(a, { type: "resume", code: "123456", token: "one" });
  await request(b, { type: "resume", code: "123456", token: "two" });
  const victory = await request(
    a,
    { type: "play", revision: 1, k: 0 },
    (m) => m.g?.winner === 0,
  );
  assert.equal(victory.scores[0], 3);
  const vote = await request(
    a,
    { type: "start" },
    (m) => m.votes?.length === 1,
  );
  assert.equal(vote.g.winner, 0);
  const next = await request(b, { type: "start" }, (m) => m.g?.winner === null);
  assert.deepEqual(next.scores, [0, 0]);
  await request(a, { type: "ping", time: 1 }, (m) => m.players?.[0].afk);
  const active = await request(
    a,
    { type: "back" },
    (m) => m.players && !m.players[0].afk,
  );
  assert(!active.players[0].bot);
  console.log(
    "Tournament scoring, rematch voting, AFK takeover and return passed.",
  );
  const host = await connect();
  const { code, token } = await request(host, {
    type: "create",
    n: 4,
    name: "Host",
    rules: { teams: true, seconds: 10 },
  });
  const guest = await connect();
  const guestSeat = await request(guest, { type: "join", code });
  assert(!JSON.stringify(guestSeat).includes(token));
  const watcher = await connect();
  const view = await request(watcher, { type: "watch", code });
  assert.equal(view.i, -1);
  assert(!view.token);
  watcher.send(JSON.stringify({ type: "start" }));
  const locked = await request(
    host,
    { type: "manage", action: "lock" },
    (m) => m.locked,
  );
  assert.equal(locked.g, null);
  const outsider = await connect();
  assert((await request(outsider, { type: "join", code })).error);
  const match = await request(host, { type: "start" }, (m) => m.g);
  assert(match.g.rules.teams);
  assert(match.remaining <= 10000);
  const move = await request(
    host,
    { type: "play", revision: match.revision },
    (m) => m.g?.rollEndsAt,
  );
  child.kill();
  await once(child, "exit");
  await boot();
  const replacement = await connect();
  const back = await request(replacement, {
    type: "resume",
    code,
    token,
    recovery: true,
  });
  assert.equal(back.i, 0);
  assert.notEqual(back.token, token);
  assert.equal(back.g.id, move.g.id);
  assert.equal(back.g.rollEndsAt, move.g.rollEndsAt);
  assert.equal(back.players[0].bot, false);
  const denied = await connect();
  assert((await request(denied, { type: "resume", code, token })).error);
  const other = await connect();
  const resumed = await request(other, {
    type: "resume",
    code,
    token: guestSeat.token,
  });
  assert.equal(resumed.i, 1);
  const transfer = await request(
    replacement,
    { type: "manage", action: "transfer", to: 1 },
    (m) => m.host === 1,
  );
  assert.equal(transfer.host, 1);
  const removed = await request(
    other,
    { type: "manage", action: "kick", to: 0 },
    (m) => m.players?.[0].bot,
  );
  assert(!removed.connected[0]);
  console.log(
    "Read-only seats, room lock, restart during a roll, recovery key rotation, host transfer and removal passed.",
  );
} finally {
  child?.kill();
}
