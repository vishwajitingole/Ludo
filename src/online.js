import { useRef, useState, useEffect } from "react";
import { hear, mute, talk } from "./audio";

export function useOnline({ setRoom, toast, onDrop, onThrow, onReaction }) {
  const socket = useRef(),
    retry = useRef(),
    listening = useRef(true);
  const [busy, setBusy] = useState(false),
    [recovering, setRecovering] = useState(false);
  const [listen, setListen] = useState(true),
    [pending, setPending] = useState(false);
  function send(type, data = {}) {
    if (socket.current?.readyState === 1)
      socket.current.send(JSON.stringify({ type, ...data }));
  }
  function connect(options, attempt = 0) {
    clearTimeout(retry.current);
    if (!attempt) setBusy(true);
    const s = new WebSocket(
      location.origin.replace("http", "ws") + "/api/ludo",
    );
    socket.current = s;
    s.binaryType = "arraybuffer";
    let current;
    const limit = setTimeout(() => s.close(), 7000);
    function fail(reason) {
      socket.current = null;
      s.close();
      setBusy(false);
      setRecovering(false);
      if (attempt) onDrop(options.code);
      toast(reason);
    }
    s.onopen = () => {
      if (socket.current !== s) return;
      const token =
        options.type !== "create"
          ? sessionStorage.getItem("room-" + options.code)
          : null;
      send(options.type, { ...options, token });
    };
    s.onmessage = (e) => {
      if (socket.current !== s) return;
      if (typeof e.data !== "string") {
        if (listening.current) hear(e.data);
        return;
      }
      const r = JSON.parse(e.data);
      clearTimeout(limit);
      if (r.error) return fail(r.error);
      if (r.to != null) return onThrow(r.from, r.to);
      if (r.reaction) return onReaction(r.from, r.reaction);
      current = r;
      sessionStorage.setItem("room-" + r.code, r.token);
      setBusy(false);
      setRecovering(false);
      setRoom({
        ...r,
        deadline: r.remaining != null ? Date.now() + r.remaining : null,
      });
    };
    s.onclose = (event) => {
      clearTimeout(limit);
      if (socket.current !== s) return;
      mute();
      if (event.code === 4001) {
        if (current) onDrop(current.code);
        return fail("This seat is open in another tab.");
      }
      const canRetry = current?.g || attempt;
      if (!canRetry || (!current && attempt >= 5)) {
        if (current) onDrop(current.code);
        return fail("Connection lost. Try joining again.");
      }
      setRecovering(true);
      const count = current ? 1 : attempt + 1;
      retry.current = setTimeout(
        () =>
          connect(
            { type: "resume", code: current?.code || options.code },
            count,
          ),
        Math.min(4000, 500 * 2 ** (count - 1)),
      );
    };
  }
  function leave() {
    clearTimeout(retry.current);
    send("leave");
    socket.current?.close();
    socket.current = null;
    mute();
    setRecovering(false);
    setBusy(false);
  }
  useEffect(
    () => () => {
      clearTimeout(retry.current);
      socket.current?.close();
      socket.current = null;
      mute();
    },
    [],
  );
  async function toggleMic(enabled) {
    if (enabled) {
      mute();
      send("mic", { on: false });
      return;
    }
    setPending(true);
    try {
      if (await talk(socket.current)) send("mic", { on: true });
    } catch {
      mute();
      toast("Allow microphone access on HTTPS or localhost.");
    } finally {
      setPending(false);
    }
  }
  return {
    connect,
    send,
    leave,
    busy,
    recovering,
    toggleMic,
    pending,
    listen,
    toggleListen: () => setListen((listening.current = !listening.current)),
  };
}
