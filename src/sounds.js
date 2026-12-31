import dice from "./public/u_qpfzpydtro-dice-142528.mp3";
import capture from "./public/when_dicekillsapawn.mp3";
import home from "./public/whenonepawngetsin.mp3";
import victory from "./public/winsong.mp3";
import tomato from "./public/tomatosquish.mp3";
import joined from "./public/joined.mp3";
import { unlock } from "./audio";

import egg from "./public/egg.wav";
import slipper from "./public/slipper.wav";
import flowers from "./public/flowers.wav";
import heart from "./public/heart.wav";
import water from "./public/water.wav";
const files = {
  egg,
  slipper,
  flowers,
  heart,
  water,
  dice,
  capture,
  home,
  victory,
  tomato,
  joined,
};
// The five one-second impact mixes have matched short-term energy.
// Leave headroom for simultaneous throws, voice and dice.
const levels = {
  egg: 0.7,
  slipper: 0.66,
  flowers: 0.68,
  heart: 0.71,
  water: 0.66,
  tomato: 0.5,
  joined: 0.5,
  victory: 0.45,
};
const buffers = new Map();
const playing = new Set();
let enabled = true,
  generation = 0,
  turn = 0,
  turnSound;

function load(key) {
  if (!buffers.has(key)) {
    const context = unlock();
    buffers.set(
      key,
      fetch(files[key])
        .then((response) => response.arrayBuffer())
        .then((bytes) => context.decodeAudioData(bytes))
        .catch(() => {
          buffers.delete(key);
          return null;
        }),
    );
  }
  return buffers.get(key);
}
export function prepareSounds() {
  for (const key of Object.keys(files)) load(key);
}
export function stopSounds() {
  generation++;
  for (const src of playing) src.stop();
  playing.clear();
  turnSound = null;
}
export function setSoundsEnabled(on) {
  enabled = on;
  if (!enabled) stopSounds();
}
export async function playSound(key, delayMs = 0) {
  if (!enabled) return;
  const context = unlock();
  const at = context.currentTime + delayMs / 1000;
  // Throws and join tunes overlap turns instead of replacing them.
  const isTurn = ["dice", "capture", "home", "victory"].includes(key);
  if (isTurn) {
    turnSound?.stop();
    turnSound = null;
    turn++;
  }
  const version = generation,
    action = turn;
  const clip = await load(key);
  if (!clip || version !== generation || (isTurn && action !== turn)) return;
  const src = context.createBufferSource();
  src.buffer = clip;
  const gain = context.createGain();
  gain.gain.value = levels[key] ?? 0.65;
  src.connect(gain).connect(context.destination);
  src.onended = () => {
    playing.delete(src);
    if (turnSound === src) turnSound = null;
    src.disconnect();
    gain.disconnect();
  };
  src.start(at);
  playing.add(src);
  if (isTurn) turnSound = src;
}
