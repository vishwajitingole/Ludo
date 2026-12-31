import React from "react";
import { colors, throws, ROLL_MS } from "./game";
import { playSound } from "./sounds";
import "./impacts/impacts.css";
export function Dice({ value = 5 }) {
  return (
    <span className="dice">
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <i
          key={i}
          style={{
            opacity: ["", "4", "08", "048", "0268", "02468", "023568"][
              value
            ].includes(i)
              ? 1
              : 0,
          }}
        />
      ))}
    </span>
  );
}
export function RollDie({ value, rolling }) {
  const front = value || 5;
  const left = [0, 2, 3, 1, 6, 4, 5][front];
  const top = [0, 3, 1, 2, 2, 1, 3][front];
  return (
    <span
      className="cube"
      style={{ "--roll-duration": ROLL_MS + "ms" }}
      aria-label={rolling ? "Rolling" : value ? "Rolled " + value : "Die"}
    >
      {[front, left, top, 7 - front, 7 - left, 7 - top].map((face, i) => (
        <span key={i}>
          <Dice value={face} />
        </span>
      ))}
    </span>
  );
}
const impacts = {
  tomato: { caption: "SPLAT!", reaction: "😂", fragment: "●" },
  egg: { caption: "CRACK!", reaction: "😳", fragment: "🥚" },
  slipper: { caption: "WHACK!", reaction: "😵", fragment: "💥" },
  flowers: { caption: "BLOOM!", reaction: "🥰", fragment: "🌸" },
  heart: { caption: "MWAH!", reaction: "😘", fragment: "💕" },
  water: { caption: "SPLASH!", reaction: "🥶", fragment: "💦" },
};

export function clearThrows() {
  document.querySelectorAll(".throw-layer").forEach((el) => el.remove());
}

function showImpact(layer, item) {
  // One short wash at a time, even when several seats hit the same player.
  if (document.querySelector(".throw-screen")) return;
  const screen = document.createElement("div");
  screen.className = "throw-screen " + item + "-screen";
  const stamp = document.createElement("strong");
  stamp.textContent = impacts[item].caption;
  screen.append(stamp);
  layer.append(screen);
  setTimeout(() => screen.remove(), 500);
}

export function splat(from, to, hitMe, item = "tomato") {
  if (!Object.hasOwn(impacts, item)) item = "tomato";
  const { reaction, fragment } = impacts[item];
  let rect = (i) => {
      const badge = document
        .getElementById("seat" + i)
        ?.getBoundingClientRect();
      return (
        badge && {
          x: badge.x + badge.width / 2,
          y: badge.y + badge.height / 2,
          size: badge.width,
        }
      );
    },
    a = rect(from),
    b = rect(to);
  if (!a || !b) return;
  const layer = document.createElement("div");
  layer.className = "throw-layer " + item + "-throw";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const impactMs = 540;
  playSound(item, impactMs);
  function fx(char, x, y, frames, ms, size) {
    let el = document.createElement("span");
    el.className = "fx";
    el.textContent = char;
    el.style.left = x + "px";
    el.style.top = y + "px";
    if (size) {
      el.classList.add("throw-stamp", item + "-stamp");
      el.style.width = size + "px";
    }
    layer.append(el);
    el.animate(frames, { duration: ms, easing: "ease-out" }).onfinish = () =>
      el.remove();
  }
  let dy = b.y - a.y,
    dx = b.x - a.x;
  if (!reduced)
    fx(
      throws[item],
      a.x,
      a.y,
      [
        { transform: "translate(0,0)" },
        {
          transform:
            "translate(" +
            (dx / 2 +
              (Math.abs(dx) > 90 ? 0 : a.x < innerWidth / 2 ? 90 : -90)) +
            "px," +
            (dy / 2 - (Math.min(a.y, b.y) < 160 ? -60 : 90)) +
            "px) rotate(220deg) scale(1.6)",
        },
        { transform: "translate(" + dx + "px," + dy + "px) rotate(400deg)" },
      ],
      impactMs,
    );
  setTimeout(() => {
    if (!layer.isConnected) return;
    setTimeout(() => layer.remove(), 1250);
    if (hitMe) showImpact(layer, item);
    // Stamp the target's face on every board, even when game sound is muted.
    fx(
      "",
      b.x,
      b.y,
      reduced
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [
            { transform: "scale(.5)" },
            { transform: "scale(1.2)", offset: 0.12 },
            { transform: "scale(1)", opacity: 1, offset: 0.62 },
            { transform: "translateY(12%) scale(.94)", opacity: 0 },
          ],
      1040,
      b.size * 1.65,
    );
    if (reduced) return;
    const x = b.x + (b.x > innerWidth / 2 ? -1 : 1) * b.size * 0.56;
    fx(
      reaction,
      x,
      b.y,
      [
        { transform: "scale(0) rotate(-25deg)" },
        {
          transform: "translateY(-35%) scale(1.12) rotate(15deg)",
          offset: 0.3,
        },
        {
          transform: "translateY(-50%) rotate(-10deg)",
          opacity: 1,
          offset: 0.7,
        },
        { transform: "translateY(-100%) rotate(10deg)", opacity: 0 },
      ],
      1200,
    );
    const count = item === "tomato" ? 14 : 9;
    const floats = item === "heart" || item === "flowers";
    for (let i = 0; i < count; i++) {
      const angle = (2 * Math.PI * i) / count;
      const radius = i % 2 ? 60 : 82;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      const drift = floats ? -60 : 42;
      fx(
        fragment,
        b.x,
        b.y,
        [
          { transform: "scale(.4)" },
          {
            transform: `translate(${x}px,${y}px) rotate(${x}deg) scale(.74)`,
            offset: 0.45,
          },
          {
            transform: `translate(${x * 1.16}px,${y + drift}px) rotate(${2 * x}deg) scale(.26)`,
            opacity: 0,
          },
        ],
        floats ? 900 : 600,
      );
    }
  }, impactMs);
}
export function Celebration() {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 84 }, (_, i) => (
        <span
          key={i}
          style={{
            "--dx": Math.cos(i * 2.4) * (50 + (i % 11) * 12) + "px",
            "--dy": Math.sin(i * 2.4) * (50 + (i % 11) * 12) + "px",
            left: ((i * 37) % 100) + "%",
            backgroundColor: colors[i % 6],
            animationDelay: (i % 13) * 0.14 + "s",
            animationDuration: 2 + (i % 8) * 0.24 + "s",
          }}
        />
      ))}
    </div>
  );
}
