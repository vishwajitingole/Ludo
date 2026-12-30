import dice from "./public/u_qpfzpydtro-dice-142528.mp3";
import capture from "./public/when_dicekillsapawn.mp3";
import home from "./public/whenonepawngetsin.mp3";
import victory from "./public/winsong.mp3";
import { unlock } from "./audio";

const files = { dice, capture, home, victory };
const buffers = new Map();
let active,
  generation = 0;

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
  active?.stop();
  active = null;
}
export async function playSound(key) {
  stopSounds();
  const version = generation;
  const clip = await load(key);
  if (!clip || version !== generation) return;
  const context = unlock();
  const src = context.createBufferSource();
  src.buffer = clip;
  const gain = context.createGain();
  gain.gain.value = key === "victory" ? 0.45 : 0.65;
  src.connect(gain).connect(context.destination);
  src.start();
  active = src;
}
