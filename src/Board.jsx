import React, { useEffect, useRef } from "react";
import * as T from "three";
import { colors, seat, square, length, moves, finish } from "./game";
import { buildTable, layout, pawnFactory } from "./table";
import { faces } from "./Lobby";
import { VoiceButton, micState } from "./Voice";
const colorNames = ["Red", "Green", "Yellow", "Blue", "Purple", "Pink"];
// Point toward the avatar from the open edge of each board layout.
const bubblePlacement = {
  4: ["right high", "left high", "left low", "right low"],
  5: ["above", "left", "above end", "left", "below"],
  6: ["above", "left", "above end", "below end", "left", "below"],
};
export default function Board({
  g,
  active,
  onMove,
  flat,
  room,
  avatar,
  connection,
}) {
  const ref = useRef(),
    buttons = useRef([]),
    badges = useRef([]),
    current = useRef();
  current.current = { g, active, onMove, flat };
  useEffect(() => {
    const el = ref.current;
    let renderer;
    if (el.getContext("webgl2", { alpha: true, antialias: true })) {
      renderer = new T.WebGLRenderer({
        alpha: true,
        antialias: true,
        canvas: el,
      });
    }
    el.dataset.rendering = renderer ? "3d" : "2d";
    const table = layout(g.n, !!renderer, g.rules?.safe);
    const { size, canvas, track, lanes, bases, anchors } = table;
    const scene = new T.Scene(),
      group = new T.Group();
    const cam = new T.PerspectiveCamera(21, 1368 / 1224, 0.1, size * 6);
    cam.position.z = size * 2.8;
    scene.add(group);
    const sun = new T.DirectionalLight(0xfffaff, 1.94);
    sun.position.set(-6, 9, 5);
    const fill = new T.DirectionalLight(0xeeeaff, 0.68);
    fill.position.set(5, -4, 6);
    scene.add(sun, fill, new T.HemisphereLight(0xfffaff, 0xc3c5ff, 1.62));
    if (renderer) buildTable(group, table);
    const pieces = [],
      L = length(g.n),
      createPawn = pawnFactory();
    g.p.forEach((row, i) =>
      row.forEach((_, k) => {
        const s = seat(i, g.n);
        pieces.push({ i, k, s, col: colors[s], ...createPawn(group, s) });
      }),
    );
    let frame, prev, priorFlat, priorActive;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const point = (p, d) =>
      d < 0
        ? bases[p.s][p.k]
        : d < L - 1
          ? track[square(g, p.i, d)]
          : lanes[p.s][d - L + 1];
    const ctx = !renderer && el.getContext("2d");
    let tilt = current.current.flat ? 1 : 0,
      lastTime = 0;
    el.width = 1368;
    el.height = 1224;
    const resize = new ResizeObserver(() => {
      const width = Math.min(
        1600,
        Math.round(
          el.clientWidth * Math.min(2.5, window.devicePixelRatio || 1),
        ),
      );
      if (renderer && width > 0)
        renderer.setSize(width, Math.round((width * 1224) / 1368), false);
      prev = null;
    });
    resize.observe(el);
    function draw(time) {
      const { g, active, flat } = current.current;
      const dt = Math.min(40, time - lastTime);
      lastTime = time;
      const target = flat ? 1 : 0;
      let change =
        prev !== g ||
        flat !== priorFlat ||
        active !== priorActive ||
        target !== tilt;
      if (!change && !draw.last && (!active || !g.die || reduced.matches)) {
        frame = requestAnimationFrame(draw);
        return;
      }
      prev = g;
      priorFlat = flat;
      priorActive = active;
      tilt = reduced.matches
        ? target
        : tilt +
          Math.sign(target - tilt) *
            Math.min(dt / 390, Math.abs(target - tilt));
      const ease = tilt * tilt * (3 - 2 * tilt);
      group.rotation.x = 0.93 + (Math.PI / 2 - 0.93) * ease;
      group.position.y = size * 0.041 * (1 - ease);
      cam.zoom = 1 - (g.n > 4 ? 0.104 : 0.024) * ease;
      cam.updateProjectionMatrix();
      let legal = active ? moves(g) : [],
        moving = false;
      pieces.forEach((p) => {
        p.pos = point(p, g.p[p.i][p.k]);
      });
      for (let p of pieces) {
        let { i, k, o, ring, pos } = p,
          stack = pieces.filter((v) => v.pos === pos),
          idx = stack.indexOf(p);
        let [x, z] = pos,
          scale =
            g.p[i][k] < 0 ? (g.n === 6 ? 0.84 : g.n === 5 ? 0.96 : 1.32) : 0.86;
        if (stack.length > 1) {
          let a = (idx * 2 * Math.PI) / stack.length;
          x += 0.29 * Math.cos(a);
          z += 0.29 * Math.sin(a);
          scale = 0.49;
        }
        ring.visible = i === g.turn && legal.includes(k);
        if (ring.visible && !reduced.matches)
          scale *= 1.08 + 0.09 * Math.sin(time * 0.008);
        const distance = g.p[i][k];
        if (!p.dest || p.dest[0] !== x || p.dest[1] !== z) {
          p.path = [];
          if (p.dest && !reduced.matches) {
            p.path.push(p.dest);
            // Follow the track around corners, including the turn into the home lane.
            if (
              p.distance >= 0 &&
              distance > p.distance &&
              distance - p.distance <= 6
            ) {
              for (let d = p.distance + 1; d < distance; d++)
                p.path.push(point(p, d));
            }
          }
          p.dest = [x, z];
          p.path.push(p.dest);
          p.since = time;
          p.duration = distance < 0 || p.distance < 0 ? 360 : 135;
          p.distance = distance;
        }
        const step = (time - p.since) / p.duration;
        let height = 0;
        if (step < p.path.length - 1) {
          moving = true;
          const index = Math.floor(step),
            t = step - index;
          const from = p.path[index],
            to = p.path[index + 1];
          x = from[0] * (1 - t) + to[0] * t;
          z = from[1] * (1 - t) + to[1] * t;
          height = 4 * t * (1 - t) * (p.duration === 360 ? 1.45 : 0.43);
        }
        const y = distance < 0 ? 0.01 : 0.18;
        o.position.set(x, height + y, z);
        p.shadow.position.set(x + 0.123 * scale, y + 0.006, z + 0.105 * scale);
        p.shadow.scale.setScalar(scale * (1 + height * 0.15));
        o.scale.setScalar(scale);
      }
      if (change || moving || legal.length || draw.last) {
        if (renderer) renderer.render(scene, cam);
        else {
          ctx.clearRect(0, 0, 1368, 1224);
          ctx.drawImage(canvas, 84, 12, 1200, 1200);
        }
        if (change) {
          g.p.forEach((_, i) => {
            const badge = badges.current[i];
            if (!badge) return;
            const [x, z] = anchors[seat(i, g.n)];
            const screen = group
              .localToWorld(new T.Vector3(x, 0, z))
              .project(cam);
            const u = renderer ? (screen.x + 1) * 50 : 50 + (x / size) * 87.72;
            const v = renderer ? (1 - screen.y) * 50 : 50 + (z / size) * 98.04;
            badge.style.left = Math.min(94.6, Math.max(5.4, u)) + "%";
            // Leave headroom for the pawns on the far edge of a tilted board.
            const offset =
              g.n > 4 && i === 1 ? -2.1 : g.n === 6 && i === 4 ? -2 : 0;
            badge.style.top = Math.min(96, Math.max(3, v + offset)) + "%";
          });
        }
        for (let p of pieces) {
          const v = p.o.localToWorld(new T.Vector3(0, 0.72, 0)).project(cam);
          p.x = renderer
            ? (v.x + 1) * 684
            : 684 + (p.o.position.x * 1200) / size;
          p.y = renderer
            ? (1 - v.y) * 612
            : 612 + (p.o.position.z * 1200) / size;
          const btn = buttons.current[p.k];
          if (p.ring.visible && btn) {
            btn.style.left = (p.x / 1368) * 100 + "%";
            btn.style.top = (p.y / 1224) * 100 + "%";
          }
          if (ctx) {
            const radius = (605 / size) * p.o.scale.x;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.beginPath();
            ctx.arc(0, 0, radius, 0, 2 * Math.PI);
            ctx.shadowColor = "#26235499";
            ctx.shadowBlur = radius * 0.35;
            ctx.shadowOffsetY = radius * 0.15;
            ctx.fillStyle = p.col;
            ctx.fill();
            ctx.shadowBlur = 0;
            ctx.shadowOffsetY = 0;
            ctx.strokeStyle = p.ring.visible ? "#fff243" : "#ffd45a";
            ctx.lineWidth = radius * 0.13;
            ctx.stroke();
            const shine = ctx.createRadialGradient(
              -radius * 0.34,
              -radius * 0.4,
              0,
              0,
              0,
              radius * 0.85,
            );
            shine.addColorStop(0, "#fff");
            shine.addColorStop(0.42, p.col);
            shine.addColorStop(1, "#2c0c394d");
            ctx.fillStyle = shine;
            ctx.fill();
            ctx.restore();
          }
        }
        draw.last = moving;
      }
      frame = requestAnimationFrame(draw);
    }
    draw(0);
    function hit(e) {
      let r = el.getBoundingClientRect(),
        best = Math.max(64, (1368 * 19) / r.width),
        result;
      for (let p of pieces)
        if (p.ring.visible) {
          let d = Math.hypot(
            ((e.clientX - r.left) * 1368) / r.width - p.x,
            ((e.clientY - r.top) * 1224) / r.height - p.y,
          );
          if (d < best) {
            best = d;
            result = p;
          }
        }
      return result;
    }
    el.onclick = (e) => {
      let p = hit(e);
      if (p) current.current.onMove(p.k);
    };
    el.onpointermove = (e) =>
      (el.style.cursor = hit(e) ? "pointer" : "default");
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      scene.traverse((o) => {
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.matcap?.dispose();
        o.material?.dispose();
        if (o.isInstancedMesh) o.dispose();
      });

      renderer?.dispose();
    };
  }, [g.n, g.rules?.safe]);
  return (
    <>
      <canvas ref={ref} aria-label="Ludo board" />
      {g.p.map((_, i) => {
        const p = room?.players[i],
          s = seat(i, g.n),
          turn = room?.g && g.turn === i;
        const name = room ? p?.name || "Open seat" : "Player " + (i + 1);
        const face = room ? p?.face : (avatar + i) % faces.length;
        const status = room?.code && p && !p.bot;
        const bubble = status && connection.bubbles[i];
        return (
          <div
            key={i}
            ref={(node) => {
              badges.current[i] = node;
            }}
            id={room?.replay ? undefined : "seat" + i}
            style={{ "--color": colors[s] }}
            role={status ? "group" : "img"}
            aria-label={
              colorNames[s] +
              " · " +
              name +
              (status ? " · " + micState(connection, p, i) : "")
            }
            className={
              "base-face" +
              (turn ? " turn" : "") +
              (connection.speaking[i] && p?.mic ? " speaking" : "") +
              (g.n > 4 ? " compact" : "")
            }
          >
            <span>
              {p?.photo ? (
                <img className="portrait" src={p.photo} alt={name} />
              ) : (
                faces[face] || "+"
              )}
            </span>
            {status && (
              <VoiceButton room={room} connection={connection} i={i} />
            )}
            {bubble && (
              <div
                key={bubble.id}
                role="status"
                aria-label={name + " · " + bubble.text}
                className={"bubble " + bubblePlacement[Math.max(4, g.n)][s]}
                data-emoji={/^\p{Extended_Pictographic}/u.test(bubble.text)}
              >
                {bubble.text}
              </div>
            )}
          </div>
        );
      })}
      {active &&
        moves(g).map((k) => {
          const d = g.p[g.turn][k];
          return (
            <button
              className="pawn-target"
              key={k}
              aria-label={
                "Move pawn " +
                (k + 1) +
                (d < 0
                  ? " from base"
                  : ", " + (finish(g.n) - d) + " steps from home")
              }
              ref={(node) => {
                buttons.current[k] = node;
              }}
              onClick={() => onMove(k)}
            />
          );
        })}
    </>
  );
}
