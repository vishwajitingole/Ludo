import test from "node:test";
import assert from "node:assert/strict";
import {
  start,
  act,
  cpu,
  finish,
  moves,
  forcedMove,
  requestPlay,
  resolveRoll,
  ROLL_MS,
} from "./src/game.js";
test("A pending roll holds the turn and rejects further play until resolved", () => {
  const g = start(6);
  const before = Date.now();
  assert.equal(ROLL_MS, 2000);
  assert(requestPlay(g));
  assert(g.rollEndsAt >= before + ROLL_MS);
  assert(!requestPlay(g));
  assert(!requestPlay(g, 0));
  assert.equal(g.turn, 0);
  assert.equal(g.stats[0].rolls, 0);
  assert.equal(g.count, 0);
  assert.equal(g.die, 0);
  assert.equal(g.roll, 0);
  assert(resolveRoll(g, () => 6));
  assert(!resolveRoll(g, () => 2));
  assert.equal(g.count, 1);
  assert.equal(g.roll, 6);
  assert.equal(g.rollEndsAt, null);
  assert(requestPlay(g, forcedMove(g)));
  assert.equal(g.p[0][0], 0);
  assert(requestPlay(g));
  assert(resolveRoll(g, () => 3));
  assert(requestPlay(g, forcedMove(g)));
  assert.equal(g.p[0][0], 3);
  assert.equal(g.turn, 1);
});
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
test("Only one distinct starting square means one forced move", () => {
  const g = start(4);
  assert.equal(forcedMove(g), null);
  for (const [pawns, die, expected] of [
    [[-1, -1, -1, -1], 6, 0],
    [[-1, -1, 8, -1], 3, 2],
    [[-1, 7, 7, -1], 2, 1],
    [[-1, 7, 7, -1], 6, null],
    [[-1, 7, 8, -1], 2, null],
    [[56, 55, 54, 53], 3, 3],
    [[56, 56, 55, 56], 2, null],
  ]) {
    g.p[0] = pawns;
    g.die = die;
    assert.equal(forcedMove(g), expected);
  }
});
test("Blocked turns pass immediately even on six and overshoots", () => {
  for (const [pawns, die] of [
    [[-1, -1, -1, -1], 4],
    [[56, 55, 56, 56], 2],
    [[56, 53, 54, 56], 6],
  ]) {
    const g = start(4);
    g.p[0] = pawns;
    act(g, undefined, () => die);
    assert.equal(g.die, 0);
    assert.equal(g.turn, 1);
    assert.equal(g.event, "No move");
    assert.equal(forcedMove(g), null);
    assert.equal(g.sixes, 0);
  }
});
test("Forced capture returns the opponent and awards one extra turn", () => {
  const g = start(4);
  g.p[0][3] = 2;
  g.p[1][0] = 43;
  act(g, undefined, () => 2);
  assert.equal(forcedMove(g), 3);
  act(g, forcedMove(g));
  assert.equal(g.turn, 0);
  assert.equal(g.p[1][0], -1);
  assert.equal(g.stats[0].captures, 1);
  assert.equal(forcedMove(g), null);
});
test("Teams protect allies and require both players to finish", () => {
  const g = start(4, 1, { teams: true });
  g.p[0][0] = 1;
  g.p[2][0] = 28;
  g.die = 1;
  act(g, 0);
  assert.equal(g.p[2][0], 28);
  for (const i of [0, 2]) {
    g.turn = i;
    g.p[i][0] = finish(4) - 1;
    g.die = 1;
    act(g, 0);
    assert.equal(g.winner, i === 0 ? null : 2);
  }
});
test("Disabling safe stars and bonus turns allows capture then passes play", () => {
  const g = start(2, 1, { safe: false, bonus: false });
  g.p[0][0] = 7;
  g.p[1][0] = 34;
  g.die = 1;
  act(g, 0);
  assert.equal(g.p[1][0], -1);
  assert.equal(g.turn, 1);
  assert.equal(g.revenge[1], 0);
});
test("A full replay restores the same match", () => {
  const g = start(4, 1, { teams: true, difficulty: "hard" });
  for (let i = 0; i < 3000 && g.winner === null; i++) act(g, cpu(g));
  assert.notEqual(g.winner, null);
  const replay = start(4, 1, g.rules);
  for (const [roll, k] of g.log) {
    act(replay, undefined, () => roll);
    if (k !== undefined) act(replay, k);
  }
  assert.deepEqual(replay.p, g.p);
  assert.deepEqual(replay.stats, g.stats);
  assert.equal(replay.winner, g.winner);
});
test("A capture requirement sends pawns around again until they qualify", () => {
  const g = start(2, 1, { capture: true });
  g.p[0][0] = 50;
  g.die = 2;
  act(g, 0);
  assert.equal(g.p[0][0], 1);
  g.turn = 0;
  g.p[0][0] = 50;
  g.die = 2;
  g.stats[0].captures = 1;
  act(g, 0);
  assert.equal(g.p[0][0], 52);
});
