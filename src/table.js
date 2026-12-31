import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { colors } from "./game";

const rot = ([x, y], a) => [
  x * Math.cos(a) - y * Math.sin(a),
  y * Math.cos(a) + x * Math.sin(a),
];
const dark = ["#a81943", "#008867", "#ea7b0a", "#164ccd", "#7233b7", "#b62077"];
const light = [
  "#ff7783",
  "#52efae",
  "#ffe669",
  "#68c4ff",
  "#d190ff",
  "#ffa7da",
];

function starPoints(r) {
  return Array.from({ length: 10 }, (_, i) => {
    const a = (i * Math.PI) / 5,
      R = i % 2 ? r * 0.53 : r;
    return [R * Math.sin(a), -R * Math.cos(a)];
  });
}

// The same layout drives the solid board, screen-space avatar anchors, move
// coordinates, and the canvas fallback on phones without a WebGL context.
export function layout(n, solid, safeStars = true) {
  const extended = n > 4,
    N = Math.max(n, 4),
    size = extended ? 20.4 : 15.95;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1536;
  const c = canvas.getContext("2d"),
    track = [],
    lanes = [],
    bases = [],
    tiles = [],
    anchors = [];
  c.translate(768, 768);
  c.scale(1536 / size, 1536 / size);
  function box(x, y, w, h, r, paint) {
    c.fillStyle = paint;
    c.beginPath();
    c.roundRect(x - w / 2, y - h / 2, w, h, r);
    c.fill();
  }
  function circle(x, y, r, paint) {
    c.fillStyle = paint;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fill();
  }
  function star(x, y, r, paint) {
    c.beginPath();
    for (const [u, v] of starPoints(r)) c.lineTo(x + u, y + v);
    c.closePath();
    c.fillStyle = paint;
    c.fill();
  }
  function gradient(x, y, x2, y2, ...stops) {
    const fill = c.createLinearGradient(x, y, x2, y2);
    stops.forEach((color, i) =>
      fill.addColorStop(i / (stops.length - 1), color),
    );
    return fill;
  }
  if (extended) {
    const r = size / 2;
    circle(0, 0, r, gradient(-6, -6, 6, 6, "#ffffff", "#9295dd"));
    circle(0, 0, r - 0.17, "#8c92cd");
    circle(
      0,
      0,
      r - 0.22,
      gradient(-6, -6, 6, 6, "#dbe2ff", "#fbfaff", "#dce4ff"),
    );
    for (let j = 0; j < 3; j++) {
      c.strokeStyle = "#9693cc55";
      c.lineWidth = 0.035;
      c.beginPath();
      c.arc(0, 0, [4.9, 5.09, 9.6][j], 0, Math.PI * 2);
      c.stroke();
    }
    for (let j = 0; j < N; j++) {
      const [x, y] = rot([-5, 0], ((j + 0.5) * 2 * Math.PI) / N);
      star(x, y, 0.35, "#a3afd4");
      star(x, y, 0.26, "#ffffff");
      for (let k = -1; k <= 1; k++) {
        const [u, v] = rot([-9.53, k * 0.55], (j * 2 * Math.PI) / N);
        circle(u, v, k ? 0.07 : 0.115, colors[j]);
      }
    }
  } else {
    box(0, 0, size, size, 0.55, gradient(-6, -6, 6, 6, "#ffffff", "#c2c9ee"));
    box(0, 0, size - 0.36, size - 0.36, 0.46, "#8794c2");
    box(0, 0, size - 0.45, size - 0.45, 0.43, "#abb6db");
  }
  for (let i = 0; i < N; i++) {
    const a = (i * 2 * Math.PI) / N,
      col = colors[i],
      R = extended ? 8.6 : 7;
    c.save();
    c.rotate(a);
    const b = extended
        ? rot([n === 6 ? -7.92 : -7.55, 0], Math.PI / N)
        : [-4.5, -4.5],
      w = extended ? (n === 6 ? 3.56 : 4.1) : 5.91;
    anchors[i] = extended
      ? rot([-11.46, 0], a + Math.PI / N)
      : rot([-7.64, -7.64], a);
    c.save();
    c.translate(...b);
    if (extended) c.rotate(Math.PI / N);
    const h = w / 2;
    box(0, 0.03, w + 0.08, w + 0.08, 0.47, dark[i]);
    box(
      0,
      -0.035,
      w,
      w - 0.06,
      0.45,
      gradient(-h, -h, h, h, light[i], col, col, dark[i]),
    );
    c.strokeStyle = "#ffffff69";
    c.lineWidth = 0.045;
    c.beginPath();
    c.roundRect(-h + 0.1, -h + 0.1, w - 0.2, w - 0.25, 0.4);
    c.stroke();
    for (let j = 0; j < 16; j++) {
      const [x, y] = rot(
        [w * (0.103 * (j % 4) - 0.155), w * 0.446],
        (Math.floor(j / 4) * Math.PI) / 2,
      );
      star(x, y, w * (j % 3 ? 0.014 : 0.022), "#ffffff57");
    }
    box(0, 0.08, w * 0.79, w * 0.79, w * 0.13, "#fff9");
    box(0, 0, w * 0.79, w * 0.79, w * 0.13, dark[i]);
    box(
      0,
      0.045,
      w * 0.759,
      w * 0.746,
      w * 0.116,
      gradient(-h, -h, h, h, "white", "#ffffff", "#dfebff"),
    );
    bases[i] = [];
    for (let u of [-1, 1])
      for (let v of [-1, 1]) {
        let x = u * w * 0.178,
          y = v * w * 0.178 + 0.06;
        const r = w * 0.148;
        circle(x, y + 0.04, r, "white");
        circle(x, y, r, gradient(x, y - r, x, y + r, dark[i], col, light[i]));
        circle(
          x,
          y + 0.03,
          r * 0.86,
          gradient(x, y - r, x, y + r, col, light[i]),
        );
        circle(x, y + 0.05, r * 0.85, "#ffffffab");
        const p = rot([x, y], extended ? Math.PI / N : 0);
        bases[i].push(rot([b[0] + p[0], b[1] + p[1]], a));
      }
    c.restore();
    lanes[i] = [];
    for (let j = 0; j < 6; j++)
      for (const k of [-1, 0, 1]) {
        const x = -R + j,
          launch = j === 1 && k === -1,
          safe = safeStars && j === 2 && k === 1,
          arrow = !j && !k;
        const tint = launch || (!k && j) ? col : "#f7faff";
        tiles.push({
          pos: rot([x, k], a),
          a,
          tint,
          mark: arrow ? "arrow" : launch || safe ? "star" : null,
          ink: launch ? "#ffffff" : safe ? "#7183b9" : col,
        });
        box(x, k, 1, 1, 0.1, "#808db9");
        if (!solid) {
          box(x, k, 0.94, 0.94, 0.087, tint);
          if (launch || safe) star(x, k, 0.4, launch ? "white" : "#8295c5");
          if (arrow) {
            c.fillStyle = col;
            c.beginPath();
            c.moveTo(x - 0.23, -0.3);
            c.lineTo(x + 0.25, 0);
            c.lineTo(x - 0.23, 0.3);
            c.fill();
          }
        }
        if (!k && j) lanes[i].push(rot([x, 0], a));
      }
    for (let j = 1; j <= 5; j++) track.push(rot([-R + j, -1], a));
    for (let j = 5; j >= 0; j--)
      track.push(rot([-R + j, 1], a + (2 * Math.PI) / N));
    track.push(
      rot([-R, 0], a + (2 * Math.PI) / N),
      rot([-R, -1], a + (2 * Math.PI) / N),
    );
    const t = R - 5.5;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(-t, -t * Math.tan(Math.PI / N));
    c.lineTo(-t, t * Math.tan(Math.PI / N));
    c.closePath();
    c.fillStyle = gradient(-t, 0, 0, 0, light[i], col, dark[i]);
    c.fill();
    c.lineWidth = 0.025;
    c.strokeStyle = "#fff9";
    c.stroke();
    lanes[i].push(rot([-t + 0.5, 0], a));
    c.restore();
  }
  if (!solid) {
    circle(0, 0, 0.75, "#fff");
    star(0, 0, 0.65, "#ffb20e");
  }
  return { canvas, size, track, lanes, bases, tiles, anchors, extended };
}

function add(parent, geometry, material, x, y, z) {
  const m = new T.Mesh(geometry, material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
function surface(color, shine = 40) {
  return new T.MeshPhongMaterial({
    color,
    specular: 0x454562,
    shininess: shine,
  });
}
function decal(parent, points, color, x, y, z, a = 0, depth = 0) {
  const shape = new T.Shape(points.map(([u, v]) => new T.Vector2(u, -v)));
  const geo = depth
    ? new T.ExtrudeGeometry(shape, {
        depth,
        bevelThickness: 0.04,
        bevelSize: 0.04,
        bevelSegments: 3,
      })
    : new T.ShapeGeometry(shape);
  const obj = add(
    parent,
    geo,
    depth ? surface(color) : new T.MeshBasicMaterial({ color }),
    x,
    y,
    z,
  );
  obj.rotation.set(-Math.PI / 2, 0, -a);
}

export function buildTable(group, { canvas, size, tiles, extended }) {
  const stack = [
    [-0.98, 0.5, -0.12, 0x1b1950],
    [-0.73, 0.43, 0, 0x4734a3],
    [-0.58, 0.24, 0.02, 0xffbb2f],
    [-0.37, 0.43, 0.02, 0x696be4],
    [-0.2, 0.38, 0, 0xf3f7ff],
  ];
  for (const [y, h, extra, col] of stack) {
    const width = size + extra;
    const slab = extended
      ? new T.CylinderGeometry(width / 2, width / 2 - 0.03, h, 128)
      : new RoundedBoxGeometry(width, h, width, 4, h * 0.48);
    add(group, slab, surface(col), 0, y, 0);
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  add(
    group,
    new T.PlaneGeometry(size, size),
    new T.MeshBasicMaterial({ map: tex, alphaTest: 0.5 }),
    0,
    0,
    0,
  ).rotation.x = -Math.PI / 2;
  const cells = new T.InstancedMesh(
    new RoundedBoxGeometry(0.962, 0.2, 0.962, 2, 0.082),
    surface(0xffffff, 70),
    tiles.length,
  );
  const matrix = new T.Matrix4();
  tiles.forEach(({ pos: [x, z], tint, a, mark, ink }, i) => {
    matrix.makeRotationY(-a);
    matrix.setPosition(x, 0.072, z);
    cells.setMatrixAt(i, matrix);
    cells.setColorAt(i, new T.Color(tint));
    if (mark)
      decal(
        group,
        mark === "star"
          ? starPoints(0.39)
          : [
              [-0.21, -0.29],
              [0.25, 0],
              [-0.21, 0.29],
            ],
        ink,
        x,
        0.178,
        z,
        a,
      );
  });
  group.add(cells);
  const r = extended ? 1.05 : 0.69;
  add(
    group,
    new T.CylinderGeometry(r, r + 0.035, 0.16, 60),
    surface(0xff9620),
    0,
    0.075,
    0,
  );
  add(
    group,
    new T.CylinderGeometry(r - 0.04, r - 0.04, 0.04, 60),
    surface(0xfff4ce),
    0,
    0.17,
    0,
  );
  decal(group, starPoints(r * 0.72), 0xffb414, 0, 0.21, 0, 0, 0.09);
}

// Soft studio reflections in view space keep the little pieces legible
// at phone size without a large environment texture or real-time shadows.
function enamel(i) {
  const c = document.createElement("canvas");
  c.width = c.height = 192;
  const ctx = c.getContext("2d");
  const gold = i < 0;
  const paint = ctx.createLinearGradient(0, 0, 0, 192);
  const stops = gold
    ? ["#fff8af", "#ffd967", "#ed8d0c", "#ffda37", "#ae520c"]
    : [light[i], colors[i], colors[i], dark[i], dark[i]];
  stops.forEach((col, index) => paint.addColorStop(index / 4, col));
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, 192, 192);
  function glow(x, y, r, alpha) {
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255," + alpha + ")");
    grad.addColorStop(1, "#ffffff00");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 192, 192);
  }
  glow(56, 43, 57, 0.69);
  glow(157, 65, 37, 0.35);
  glow(96, 178, 49, 0.23);
  ctx.fillStyle = "#ffffffee";
  ctx.beginPath();
  ctx.ellipse(57, 45, 18, 10, -0.63, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffffb0";
  ctx.beginPath();
  ctx.arc(37, 68, 5, 0, 2 * Math.PI);
  ctx.fill();
  const rim = ctx.createRadialGradient(96, 96, 68, 96, 96, 96);
  rim.addColorStop(0, "#fff0");
  rim.addColorStop(0.75, "#fff2");
  rim.addColorStop(1, "#fffb");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, 192, 192);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  return new T.MeshMatcapMaterial({ matcap: map });
}
export function pawnFactory() {
  const maps = new Map(),
    gold = enamel(-1);
  const lathe = (pts) =>
    new T.LatheGeometry(
      pts.map(([r, y]) => new T.Vector2(r, y)),
      32,
    );
  const body = lathe([
    [0, 0],
    [0.44, 0],
    [0.5, 0.045],
    [0.52, 0.103],
    [0.52, 0.18],
    [0.51, 0.23],
    [0.48, 0.28],
    [0.4, 0.34],
    [0.34, 0.41],
    [0.29, 0.5],
    [0.238, 0.63],
    [0.22, 0.78],
    [0, 0.8],
  ]);
  const stripe = lathe([
    [0.516, 0.115],
    [0.527, 0.13],
    [0.527, 0.18],
    [0.516, 0.193],
  ]);
  const collar = lathe([
    [0.23, 0.66],
    [0.28, 0.68],
    [0.293, 0.72],
    [0.285, 0.753],
    [0.25, 0.775],
    [0.2, 0.78],
  ]);
  const head = new T.SphereGeometry(0.411, 32, 22);
  const disc = document.createElement("canvas");
  disc.width = disc.height = 96;
  const ctx = disc.getContext("2d"),
    gradient = ctx.createRadialGradient(48, 48, 10, 48, 48, 48);
  gradient.addColorStop(0, "#130634b8");
  gradient.addColorStop(0.48, "#1b174969");
  gradient.addColorStop(1, "#1b174900");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 96, 96);
  const shadowMat = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(disc),
    transparent: true,
    depthWrite: false,
  });
  const shadowGeo = new T.PlaneGeometry(1.75, 1.55);
  const ringGeo = new T.RingGeometry(0.55, 0.69, 40),
    ringMat = new T.MeshBasicMaterial({ color: 0xffef49 });
  return (group, s) => {
    if (!maps.has(s)) maps.set(s, enamel(s));
    const mat = maps.get(s),
      o = new T.Group();
    group.add(o);
    add(o, body, mat, 0, 0, 0);
    add(o, stripe, gold, 0, 0, 0);
    add(o, collar, gold, 0, 0, 0);
    add(o, head, mat, 0, 1.105, 0);
    const shadow = add(group, shadowGeo, shadowMat, 0, 0, 0);
    shadow.rotation.x = -Math.PI / 2;
    const ring = add(o, ringGeo, ringMat, 0, 0.04, 0);
    ring.rotation.x = -Math.PI / 2;
    return { o, ring, shadow };
  };
}
