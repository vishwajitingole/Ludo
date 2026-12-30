export const colors = [
  "#ff394e",
  "#16cc83",
  "#ffbd17",
  "#2585ff",
  "#af50ff",
  "#ff709e",
];
export const seat = (i, n) => (n === 2 ? i * 2 : i);
export const length = (n) => Math.max(n, 4) * 13;
export const square = (g, i, d) => (seat(i, g.n) * 13 + d) % length(g.n);
// Exit the shared track at L - 2, then traverse five colored cells and home.
export const finish = (n) => length(n) + 4;
export const home = (g, i) => g.p[i].filter((d) => d === finish(g.n)).length;
export const reactions = [
  "👋",
  "😂",
  "👏",
  "😮",
  "❤️",
  "🔥",
  "Good luck!",
  "Nice move!",
  "Oops!",
  "Good game!",
];
export const start = (n, goal = 4) => ({
  n,
  goal: goal === 1 ? 1 : 4,
  p: Array.from({ length: n }, () => Array(4).fill(-1)),
  stats: Array.from({ length: n }, () => ({ rolls: 0, sixes: 0, captures: 0 })),
  history: [],
  turn: 0,
  die: 0,
  roll: 0,
  rollEndsAt: null,
  count: 0,
  winner: null,
  sixes: 0,
  event: "",
});
export function moves(g) {
  return g.p[g.turn]
    .map((d, i) =>
      g.die && (d < 0 ? g.die === 6 : d + g.die <= finish(g.n)) ? i : -1,
    )
    .filter((i) => i >= 0);
}
// Lock the turn while the die tumbles. Only the game timer resolves a roll.
export const ROLL_MS = 2000;
export function requestPlay(g, k) {
  if (g.rollEndsAt || g.winner !== null) return false;
  if (g.die) return act(g, k);
  if (k !== undefined) return false;
  g.rollEndsAt = Date.now() + ROLL_MS;
  g.event = "";
  return true;
}
export function resolveRoll(g, random) {
  if (!g.rollEndsAt) return false;
  g.rollEndsAt = null;
  return act(g, undefined, random);
}

// Let players read the rolled value before a forced move.
export const AUTO_MOVE_MS = 580;
// Pawns at the same distance (including in base) are interchangeable.
export function forcedMove(g) {
  if (!g?.die || g.winner !== null) return null;
  const choices = moves(g);
  const row = g.p[g.turn];
  const first = choices[0];
  return choices.length && choices.every((k) => row[k] === row[first])
    ? first
    : null;
}

export function act(g, k, random = () => 1 + Math.floor(Math.random() * 6)) {
  if (g.winner !== null) return false;
  const i = g.turn,
    L = length(g.n),
    stats = g.stats[i];
  let bonus = false,
    detail = "";
  if (!g.die) {
    if (k !== undefined) return false;
    g.event = "";
    g.die = g.roll = random();
    g.count++;
    stats.rolls++;
    if (g.die === 6) stats.sixes++;
    g.sixes = g.die === 6 ? g.sixes + 1 : 0;
    if (g.sixes < 3 && moves(g).length) return true;
    g.event = g.sixes === 3 ? "Three sixes!" : "No move";
  } else {
    if (!moves(g).includes(k)) return false;
    g.event = "";
    const from = g.p[i][k],
      d = from < 0 ? 0 : from + g.die;
    g.p[i][k] = d;
    detail = from < 0 ? "Left base" : "Moved " + g.die;
    bonus = g.die === 6 || d === finish(g.n);
    if (d === finish(g.n)) {
      g.event = "Home!";
      if (home(g, i) >= g.goal) g.winner = i;
    }
    if (d < L - 1 && ![0, 8].includes(d % 13)) {
      g.p.forEach((row, j) => {
        if (j === i) return;
        row.forEach((b, h) => {
          if (b >= 0 && b < L - 1 && square(g, i, d) === square(g, j, b)) {
            row[h] = -1;
            stats.captures++;
            bonus = true;
            g.event = "Captured!";
          }
        });
      });
    }
  }
  g.history.unshift({ player: i, roll: g.roll, detail: g.event || detail });
  if (g.history.length > 6) g.history.pop();
  if (!bonus) {
    g.turn = (i + 1) % g.n;
    g.sixes = 0;
  }
  g.die = 0;
  return true;
}
export function cpu(g) {
  let best = -Infinity,
    choice;
  for (let k of moves(g)) {
    let next = structuredClone(g);
    act(next, k);
    let score =
      (next.winner !== null
        ? 300
        : next.event === "Captured!"
          ? 200
          : next.event
            ? 150
            : g.p[g.turn][k] < 0
              ? 90
              : g.p[g.turn][k]) +
      Math.random() * 10;
    if (score > best) {
      best = score;
      choice = k;
    }
  }
  return choice;
}
