import test from "node:test";
import assert from "node:assert/strict";
import { start, act, cpu, finish, moves } from "./src/game.js";
test("six, release, illegal move, three sixes", () => {
  let g = start(4);
  for (let i = 0; i < 3; i++) {
    assert(act(g, undefined, () => 6));
    if (i < 2) {
      assert(!act(g, 9));
      assert(act(g, i));
    }
  }
  assert.equal(g.turn, 1);
  assert.deepEqual(g.p[0], [0, 0, -1, -1]);
});
test("stars protect and ordinary squares capture", () => {
  for (let target of [8, 9]) {
    let g = start(4);
    g.p[0][0] = target - 1;
    g.p[1][0] = target + 39;
    act(g, undefined, () => 1);
    act(g, 0);
    assert.equal(g.p[1][0], target === 8 ? 47 : -1);
  }
});
test("exact finish", () => {
  let g = start(6);
  g.p[0] = [82, 82, 82, 81];
  g.die = 2;
  assert.deepEqual(moves(g), []);
  g.die = 1;
  act(g, 3);
  assert.equal(g.winner, 0);
});
for (let n = 2; n <= 6; n++)
  test(n + " players can finish", () => {
    let g = start(n),
      seed = 42;
    for (let i = 0; i < 10000 && g.winner === null; i++) {
      assert(
        act(g, cpu(g), () => 1 + ((seed = (seed * 16807) % 2147483647) % 6)),
      );
    }
    assert(g.p[g.winner].every((d) => d === finish(n)));
  });
test("Sprint ends on the first exact finish, Classic continues", () => {
  for (const goal of [1, 4]) {
    const g = start(5, goal);
    g.p[0][0] = finish(5) - 1;
    assert(act(g, undefined, () => 1));
    assert(act(g, 0));
    assert.equal(g.winner, goal === 1 ? 0 : null);
    assert.equal(g.history[0].detail, "Home!");
    assert.equal(g.stats[0].rolls, 1);
  }
});
test("Count multiple captures once per pawn and preserve game on invalid input", () => {
  const g = start(4);
  g.p[0][0] = 3;
  g.p[1] = [48, 48, -1, -1];
  act(g, undefined, () => 6);
  act(g, 0);
  assert.deepEqual(g.stats[0], { rolls: 1, sixes: 1, captures: 2 });
  assert.equal(g.event, "Captured!");
  const before = structuredClone(g);
  assert.equal(act(g, 4), false);
  assert.deepEqual(g, before);
});
test("Keep only the last six resolved moves", () => {
  const g = start(2);
  for (let i = 0; i < 10; i++) act(g, undefined, () => 1);
  assert.equal(g.history.length, 6);
  assert.equal(g.stats[0].rolls, 5);
  assert.equal(g.stats[1].rolls, 5);
});
