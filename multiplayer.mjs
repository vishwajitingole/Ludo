import WebSocket from "ws";
import { once } from "node:events";
import assert from "node:assert/strict";
const clients = [];
function next(s, accept) {
  return new Promise((resolve, reject) => {
    const id = setTimeout(
      () => reject(Error("Timed out waiting for update")),
      4000,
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
    let s = new WebSocket("ws://127.0.0.1:3099/api/ludo");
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
  let rolled = clients.map((s) => next(s, (m) => m.g?.count === 1));
  send(0, "play", { revision: snapshots[0].revision });
  let results = await Promise.all(rolled);
  for (let r of results) assert.deepEqual(r.g, results[0].g);
  const lost = next(clients[2], (m) => m.players?.[5]?.bot);
  clients[5].close();
  await lost;
  clients[5] = new WebSocket("ws://127.0.0.1:3099/api/ludo");
  await once(clients[5], "open");
  const back = next(clients[5], (m) => m.i === 5);
  send(5, "resume", { code, token: snapshots[5].token });
  const restored = await back;
  assert.equal(restored.players[5].bot, false);
  assert.deepEqual(restored.g, results[0].g);
  console.log(
    "Six clients synced a sprint match, reactions, a tomato throw, a roll and seat recovery.",
  );
  clients.forEach((_, i) => send(i, "leave"));
} finally {
  clients.forEach((s) => s.close());
}
