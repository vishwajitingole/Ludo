import React, { useEffect, useRef } from "react";
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { colors, seat, square, length, moves, finish } from "./game";
const rot = ([x, y], a) => [
  x * Math.cos(a) - y * Math.sin(a),
  y * Math.cos(a) + x * Math.sin(a),
];
function layout(n) {
  const extended = n > 4,
    N = Math.max(n, 4),
    size = extended ? 20 : 15.8,
    canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1800;
  const c = canvas.getContext("2d"),
    track = [],
    lanes = [],
    bases = [];
  c.translate(900, 900);
  c.scale(1800 / size, 1800 / size);
  function box(x, y, w, h, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x - w / 2, y - h / 2, w, h, r);
    c.fill();
  }
  function circle(x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  function star(x, y, r, color) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      let a = (i * Math.PI) / 5,
        R = i % 2 ? r * 0.51 : r;
      c.lineTo(x + R * Math.sin(a), y - R * Math.cos(a));
    }
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }
  box(0, 0, size, size, 0.53, "#fcfcff");
  for (let i = 0; i < N; i++) {
    const a = (i * 2 * Math.PI) / N,
      col = colors[i],
      R = extended ? 8.6 : 7;
    c.save();
    c.rotate(a);
    let b = extended
        ? rot([n === 6 ? -7.92 : -7.55, 0], Math.PI / N)
        : [-4.5, -4.5],
      w = extended ? (n === 6 ? 3.56 : 4.1) : 5.94;
    c.save();
    c.translate(...b);
    if (extended) c.rotate(Math.PI / N);
    box(0, 0, w, w, 0.29, col);
    box(0, 0, w * 0.77, w * 0.77, 0.4, "#0002");
    box(0, 0.09, w * 0.74, w * 0.74, 0.35, "white");
    bases[i] = [];
    for (let u of [-1, 1])
      for (let v of [-1, 1]) {
        let x = u * w * 0.173,
          y = v * w * 0.173 + 0.08;
        circle(x, y, w * 0.143, col);
        circle(x, y, w * 0.12, "#fff9");
        let p = rot([x, y], extended ? Math.PI / N : 0);
        bases[i].push(rot([b[0] + p[0], b[1] + p[1]], a));
      }
    c.restore();
    lanes[i] = [];
    for (let j = 0; j < 6; j++)
      for (let k of [-1, 0, 1]) {
        const x = -R + j,
          launch = j === 1 && k === -1,
          safe = j === 2 && k === 1;
        box(x, k, 1.01, 1.01, 0.07, "#b9c3dc");
        box(x, k, 0.94, 0.94, 0.06, launch || (!k && j) ? col : "#f5f8ff");
        if (launch || safe) star(x, k, 0.4, launch ? "white" : "#97a5bf");
        if (k === 0 && j) lanes[i].push(rot([x, 0], a));
        if (!j && !k) {
          c.fillStyle = col;
          c.beginPath();
          c.moveTo(x - 0.23, -0.3);
          c.lineTo(x + 0.25, 0);
          c.lineTo(x - 0.23, 0.3);
          c.fill();
        }
      }
    for (let j = 1; j <= 5; j++) track.push(rot([-R + j, -1], a));
    for (let j = 5; j >= 0; j--)
      track.push(rot([-R + j, 1], a + (2 * Math.PI) / N));
    track.push(
      rot([-R, 0], a + (2 * Math.PI) / N),
      rot([-R, -1], a + (2 * Math.PI) / N),
    );
    let t = R - 5.5;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(-t, -t * Math.tan(Math.PI / N));
    c.lineTo(-t, t * Math.tan(Math.PI / N));
    c.fillStyle = col;
    c.fill();
    lanes[i].push(rot([-t + 0.5, 0], a));
    c.restore();
  }
  circle(0, 0, 0.8, "#fff");
  star(0, 0, 0.68, "#ffb20e");
  return { canvas, size, track, lanes, bases };
}
export default function Board({ g, active, onMove, flat }) {
  const ref = useRef(),
    buttons = useRef([]),
    current = useRef();
  current.current = { g, active, onMove, flat };
  useEffect(() => {
    const el = ref.current,
      { size, canvas, track, lanes, bases } = layout(g.n);
    let renderer;
    try {
      renderer = new T.WebGLRenderer({
        alpha: true,
        antialias: true,
        canvas: el,
      });
    } catch {}
    const scene = new T.Scene(),
      cam = new T.OrthographicCamera(
        -size * 0.57,
        size * 0.57,
        size * 0.51,
        -size * 0.51,
        0.1,
        100,
      );
    cam.position.z = 40;
    const group = new T.Group();
    scene.add(group);
    let light = new T.DirectionalLight(0xfff7ef, 2.15);
    light.position.set(-6, 12, 6);
    scene.add(light, new T.HemisphereLight(0xffffff, 0xbec5ff, 1.8));
    function mesh(parent, geo, mat, x, y, z) {
      let obj = new T.Mesh(geo, mat);
      obj.position.set(x, y, z);
      parent.add(obj);
      return obj;
    }
    for (let [y, col] of [
      [-0.75, 0x4653b7],
      [-0.53, 0x8495ec],
      [-0.32, 0xf4f7ff],
    ])
      mesh(
        group,
        new RoundedBoxGeometry(size, 0.59, size, 4, 0.27),
        new T.MeshStandardMaterial({ color: col }),
        0,
        y,
        0,
      );
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    mesh(
      group,
      new T.PlaneGeometry(size, size),
      new T.MeshBasicMaterial({ map: tex, transparent: true }),
      0,
      0,
      0,
    ).rotation.x = -Math.PI / 2;
    const pieces = [],
      L = length(g.n);
    g.p.forEach((row, i) =>
      row.forEach((_, k) => {
        let s = seat(i, g.n),
          col = colors[s],
          o = new T.Group();
        group.add(o);
        const mat = new T.MeshPhongMaterial({
          color: col,
          specular: 0x999999,
          shininess: 38,
        });
        mesh(
          o,
          new T.LatheGeometry(
            [
              [0, 0],
              [0.42, 0],
              [0.49, 0.06],
              [0.5, 0.14],
              [0.45, 0.22],
              [0.34, 0.31],
              [0.24, 0.55],
              [0.23, 0.75],
              [0, 0.8],
            ].map((p) => new T.Vector2(...p)),
            40,
          ),
          mat,
          0,
          0,
          0,
        );
        mesh(o, new T.SphereGeometry(0.405, 40, 28), mat, 0, 0.99, 0);
        mesh(
          o,
          new T.TorusGeometry(0.458, 0.025, 8, 40),
          new T.MeshBasicMaterial({
            color: 0xffffff,
            opacity: 0.55,
            transparent: true,
          }),
          0,
          0.2,
          0,
        ).rotation.x = Math.PI / 2;
        for (let j = 0; j < 6; j++)
          mesh(
            o,
            new T.CircleGeometry(0.48 + j * 0.05, 32),
            new T.MeshBasicMaterial({
              color: 0x141137,
              transparent: true,
              opacity: 0.1,
            }),
            0.1,
            0.012 + j * 0.001,
            -0.07,
          ).rotation.x = -Math.PI / 2;
        let ring = mesh(
          o,
          new T.RingGeometry(0.56, 0.68, 40),
          new T.MeshBasicMaterial({ color: 0xffed39 }),
          0,
          0.04,
          0,
        );
        ring.rotation.x = -Math.PI / 2;
        pieces.push({ i, k, s, col, o, ring });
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
    el.width = 1368;
    el.height = 1224;
    renderer?.setSize(1368, 1224, false);
    function draw(time) {
      const { g, active, flat } = current.current;
      let change = prev !== g || flat !== priorFlat || active !== priorActive;
      priorActive = active;
      if (!change && !draw.last && (!active || !g.die || reduced.matches)) {
        frame = requestAnimationFrame(draw);
        return;
      }
      prev = g;
      priorFlat = flat;
      group.rotation.set(
        flat ? Math.PI / 2 : 1.02,
        flat ? 0 : -0.115,
        0,
        "XYZ",
      );
      cam.zoom = flat ? 0.97 : 1;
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
        o.position.set(x, height, z);
        o.scale.setScalar(scale);
      }
      if (change || moving || legal.length || draw.last) {
        if (renderer) renderer.render(scene, cam);
        else {
          ctx.clearRect(0, 0, 1368, 1224);
          ctx.drawImage(canvas, 84, 12, 1200, 1200);
        }
        for (let p of pieces) {
          const v = p.o.localToWorld(new T.Vector3(0, 0.6, 0)).project(cam);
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
            ctx.beginPath();
            ctx.arc(p.x, p.y, 35 * p.o.scale.x, 0, 7);
            ctx.fillStyle = p.col;
            ctx.fill();
            ctx.strokeStyle = p.ring.visible ? "yellow" : "white";
            ctx.lineWidth = 6;
            ctx.stroke();
          }
        }
        draw.last = moving;
      }
      frame = requestAnimationFrame(draw);
    }
    draw(0);
    function hit(e) {
      let r = el.getBoundingClientRect(),
        best = 64,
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
      cancelAnimationFrame(frame);
      scene.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      tex.dispose();
      renderer?.dispose();
    };
  }, [g.n]);
  return (
    <>
      <canvas ref={ref} aria-label="Ludo board" />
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
