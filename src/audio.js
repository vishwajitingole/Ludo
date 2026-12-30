let ctx, stream, node, source;
const outputs = new Map();
export function unlock() {
  ctx ??= new AudioContext();
  if (ctx.state !== "running") ctx.resume();
  return ctx;
}
export function silenceVoice(seat) {
  for (const [id, channel] of outputs) {
    if (seat === undefined || seat === id) {
      channel.output.disconnect();
      outputs.delete(id);
    }
  }
}
// Track short bursts of speech for the avatar indicator, even when the
// listener has locally muted incoming audio.
function speaking(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i += 4) sum += samples[i] * samples[i];
  return sum / (samples.length / 4) > 550 * 550;
}
export function hear(data, enabled, mutedPlayers, onVoice) {
  const id = new Uint8Array(data)[0];
  const samples = new Int16Array(data, 2);
  if (speaking(samples)) onVoice(id);
  if (!enabled || mutedPlayers.has(id) || ctx?.state !== "running") return;
  if (!outputs.has(id)) {
    const output = ctx.createGain();
    output.connect(ctx.destination);
    outputs.set(id, { output, until: 0 });
  }
  const channel = outputs.get(id);
  let until = channel.until;
  if (until > ctx.currentTime + 0.35) return;
  const buffer = ctx.createBuffer(1, 1024, 16000);
  buffer.copyToChannel(
    Float32Array.from(samples, (x) => x / 32768),
    0,
  );
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(channel.output);
  until = Math.max(ctx.currentTime + 0.02, until);
  src.start(until);
  channel.until = until + buffer.duration;
}
let generation = 0;
export function mute() {
  generation++;
  if (node) node.onaudioprocess = null;
  source?.disconnect();
  node?.disconnect();
  stream?.getTracks().forEach((t) => t.stop());
  stream = node = source = null;
}
export async function talk(socket, onVoice, onEnd) {
  unlock();
  mute();
  const id = generation;
  const input = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });
  if (id !== generation || socket.readyState !== 1) {
    input.getTracks().forEach((t) => t.stop());
    return false;
  }
  stream = input;
  input.getAudioTracks()[0].onended = () => {
    if (id === generation) {
      mute();
      onEnd();
    }
  };
  // Send mono PCM, with a 64ms packet independent of hardware sample rate.
  node = ctx.createScriptProcessor(1024, 1, 1);
  const packet = new Int16Array(1024);
  let j = 0,
    offset = 0;
  node.onaudioprocess = (e) => {
    if (id !== generation) return;
    const data = e.inputBuffer.getChannelData(0);
    for (; offset < data.length; offset += ctx.sampleRate / 16000) {
      packet[j++] = Math.max(-1, Math.min(1, data[Math.floor(offset)])) * 32767;
      if (j === 1024) {
        j = 0;
        if (socket.readyState === 1 && socket.bufferedAmount < 16384) {
          socket.send(packet);
          if (speaking(packet)) onVoice();
        }
      }
    }
    offset -= data.length;
  };
  source = ctx.createMediaStreamSource(stream);
  source.connect(node);
  node.connect(ctx.destination);
  return true;
}
