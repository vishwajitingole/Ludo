let ctx,
  stream,
  node,
  queues = [];
export function unlock() {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}
export function hear(data) {
  if (!ctx || ctx.state !== "running") return;
  let id = new Uint8Array(data)[0],
    until = queues[id] || 0;
  let buffer = ctx.createBuffer(1, 1024, 16000);
  buffer.copyToChannel(
    Float32Array.from(new Int16Array(data, 2), (x) => x / 32768),
    0,
  );
  let src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  if (until > ctx.currentTime + 0.35) return;
  until = Math.max(ctx.currentTime + 0.02, until);
  src.start(until);
  queues[id] = until + buffer.duration;
}
let generation = 0;
export function mute() {
  generation++;
  stream?.getTracks().forEach((t) => t.stop());
  node?.disconnect();
  node = null;
}
export async function talk(socket) {
  unlock();
  mute();
  let id = generation;
  let input = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
  });
  if (id !== generation || socket.readyState !== 1) {
    input.getTracks().forEach((t) => t.stop());
    return false;
  }
  stream = input;
  node = ctx.createScriptProcessor(2048, 1, 1);
  let packet = new Int16Array(1024),
    j = 0,
    offset = 0;
  node.onaudioprocess = (e) => {
    let data = e.inputBuffer.getChannelData(0);
    for (; offset < data.length; offset += ctx.sampleRate / 16000) {
      packet[j++] = Math.max(-1, Math.min(1, data[Math.floor(offset)])) * 32767;
      if (j === 1024) {
        j = 0;
        if (socket.readyState === 1 && socket.bufferedAmount < 16384)
          socket.send(packet);
      }
    }
    offset -= data.length;
  };
  ctx.createMediaStreamSource(stream).connect(node);
  node.connect(ctx.destination);
  return true;
}
