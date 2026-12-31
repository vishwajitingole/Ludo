import WebSocket from "ws";
import { once } from "node:events";
import assert from "node:assert/strict";
import { ROLL_MS } from "./src/game.js";
const clients = [];
function next(s, accept) {
  return new Promise((resolve, reject) => {
    const id = setTimeout(
      () => reject(Error("Timed out waiting for update")),
      8000,
    );
    function receive(data) {
      let m = JSON.parse(data);
      if (accept(m)) {
        clearTimeout(id);
        s.off("message", receive);
        resolve(m);
      }
    }
    s.on("message", receive);
  });
}
function send(i, type, data = {}) {
  clients[i].send(JSON.stringify({ type, ...data }));
}
try {
  let code;
  for (let i = 0; i < 6; i++) {
    let s = new WebSocket(
      "ws://127.0.0.1:" + (process.env.PORT || 3099) + "/api/ludo",
    );
    clients.push(s);
    await once(s, "open");
    let result = next(s, (m) => m.i === i);
    send(i, i ? "join" : "create", { code, n: 6, goal: 1, name: "Test " + i });
    code = (await result).code;
  }
  let started = clients.map((s) => next(s, (m) => m.g));
  send(0, "start");
  const snapshots = await Promise.all(started);
  for (let r of snapshots) {
    assert(r.players.every((p) => !p.bot));
    assert.equal(r.g.goal, 1);
    assert(r.remaining > 29000);
  }
  let reacted = clients.map((s) =>
    next(s, (m) => m.from === 3 && m.reaction === "Nice move!"),
  );
  send(3, "react", { reaction: "Nice move!" });
  await Promise.all(reacted);
  let thrown = clients.map((s) => next(s, (m) => m.to === 5 && m.from === 2));
  send(2, "throw", { to: 5 });
  await Promise.all(thrown);
  // All six seats begin in base. A non-six passes without input and
  // the first six must launch a pawn on all clients without a play request.
  let results = snapshots,
    released = false;
  for (let count = 1; count <= 100; count++) {
    const { g, revision } = results[0];
    const startedAt = Date.now();
    const rolling = clients.map((s) => next(s, (m) => m.g?.rollEndsAt));
    const rolled = clients.map((s) => next(s, (m) => m.g?.count === count));
    send(g.turn, "play", { revision });
    const pending = await Promise.all(rolling);
    for (const r of pending) {
      assert.equal(r.g.turn, g.turn);
      assert.equal(r.g.count, g.count);
      assert.equal(r.g.roll, g.roll);
      assert.equal(r.g.rollEndsAt, pending[0].g.rollEndsAt);
      assert.equal(r.remaining, null);
    }
    // Even a second request with the current revision can't skip the roll.
    send(g.turn, "play", { revision: pending[0].revision });
    results = await Promise.all(rolled);
    assert(Date.now() - startedAt >= ROLL_MS - 25);
    assert.equal(results[0].g.rollEndsAt, null);
    for (const r of results) assert.deepEqual(r.g, results[0].g);
    if (results[0].g.roll === 6) {
      assert.equal(results[0].remaining, null);
      const resolved = clients.map((s) =>
        next(s, (m) => m.g?.count === count && !m.g.die),
      );
      results = await Promise.all(resolved);
      for (const r of results) {
        assert.deepEqual(r.g.p[g.turn], [0, -1, -1, -1]);
        assert.equal(r.g.turn, g.turn);
        assert.equal(r.revision, revision + 3);
        assert.deepEqual(r.g, results[0].g);
      }
      released = true;
      break;
    }
    assert.equal(results[0].g.turn, (g.turn + 1) % g.n);
    assert.equal(results[0].g.event, "No move");
  }
  assert(released, "Expected a six within 100 rolls");
  const lost = next(clients[2], (m) => m.players?.[5]?.bot);
  clients[5].close();
  await lost;
  clients[5] = new WebSocket(
    "ws://127.0.0.1:" + (process.env.PORT || 3099) + "/api/ludo",
  );
  await once(clients[5], "open");
  const back = next(clients[5], (m) => m.i === 5);
  send(5, "resume", { code, token: snapshots[5].token });
  const restored = await back;
  assert.equal(restored.players[5].bot, false);
  assert.deepEqual(restored.g, results[0].g);
  console.log(
    "Six clients synced two-second rolls, reactions, a tomato throw, automatic pawn release and seat recovery.",
  );
  clients.forEach((_, i) => send(i, "leave"));
} finally {
  clients.forEach((s) => s.close());
}
