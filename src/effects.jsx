import React from "react";
import { colors } from "./game";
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
export function splat(from, to) {
  let rect = (i) => document.getElementById("p" + i)?.getBoundingClientRect(),
    a = rect(from),
    b = rect(to);
  if (!a || !b) return;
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
    a.x + 30,
    a.y + 23,
    [
      { transform: "translate(0,0)" },
      {
        transform:
          "translate(" +
          (dx / 2 + (dx ? 0 : a.x < 120 ? 90 : -100)) +
          "px," +
          (dy / 2 - (dx ? 90 : 40)) +
          "px) rotate(220deg) scale(1.6)",
      },
      { transform: "translate(" + dx + "px," + dy + "px) rotate(400deg)" },
    ],
    560,
  );
  setTimeout(() => {
    for (let i = 0; i < 14; i++)
      fx(
        "●",
        b.x + 30,
        b.y + 23,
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
  }, 540);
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
