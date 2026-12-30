import React from "react";
import { colors } from "./game";
import { playSound } from "./sounds";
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
export function RollDie({ value }) {
  const side = [0, 2, 3, 1, 6, 4, 5][value];
  return (
    <span className="cube" aria-label={"Rolled " + value}>
      {[value, side, 7 - side, 7 - value].map((face, i) => (
        <span key={i}>
          <Dice value={face} />
        </span>
      ))}
    </span>
  );
}
export function splat(from, to) {
  let rect = (i) => {
      const badge = document
        .getElementById("seat" + i)
        ?.getBoundingClientRect();
      return (
        badge && { x: badge.x + badge.width / 2, y: badge.y + badge.height / 2 }
      );
    },
    a = rect(from),
    b = rect(to);
  if (!a || !b) return;
  const impactMs = 540;
  playSound("tomato", impactMs);
  function fx(char, x, y, frames, ms) {
    let el = document.createElement("span");
    el.className = "fx";
    el.textContent = char;
    el.style.left = x + "px";
    el.style.top = y + "px";
    document.body.append(el);
    el.animate(frames, { duration: ms, easing: "ease-out" }).onfinish = () =>
      el.remove();
  }
  let dy = b.y - a.y,
    dx = b.x - a.x;
  fx(
    "🍅",
    a.x,
    a.y,
    [
      { transform: "translate(0,0)" },
      {
        transform:
          "translate(" +
          (dx / 2 + (Math.abs(dx) > 90 ? 0 : a.x < innerWidth / 2 ? 90 : -90)) +
          "px," +
          (dy / 2 - (Math.min(a.y, b.y) < 160 ? -60 : 90)) +
          "px) rotate(220deg) scale(1.6)",
      },
      { transform: "translate(" + dx + "px," + dy + "px) rotate(400deg)" },
    ],
    impactMs,
  );
  setTimeout(() => {
    for (let i = 0; i < 14; i++)
      fx(
        "●",
        b.x,
        b.y,
        [
          {},
          {
            transform:
              "translate(" +
              Math.cos(i * 3) * 62 +
              "px," +
              Math.sin(i * 3) * 56 +
              "px) scale(.2)",
            opacity: 0,
          },
        ],
        540,
      );
  }, impactMs);
}
export function Celebration() {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 84 }, (_, i) => (
        <span
          key={i}
          style={{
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
