import { useRef, useState, useEffect } from "react";
import { hear, mute, talk, silenceVoice } from "./audio";

export function useOnline({ setRoom, toast, onDrop, onThrow, onReaction }) {
  const socket = useRef(),
    retry = useRef(),
    listening = useRef(true);
  const [busy, setBusy] = useState(false),
    [recovering, setRecovering] = useState(false);
  const [listen, setListen] = useState(true),
    [pending, setPending] = useState(false);
  const [speaking, setSpeaking] = useState({});
  const speechTimers = useRef({});
  function markSpeaking(i) {
    const timers = speechTimers.current;
    if (!timers[i]) setSpeaking((prev) => ({ ...prev, [i]: true }));
    clearTimeout(timers[i]);
    timers[i] = setTimeout(() => {
      delete timers[i];
      setSpeaking((prev) => ({ ...prev, [i]: false }));
    }, 350);
  }
  function resetVoice() {
    mute();
    silenceVoice();
    Object.values(speechTimers.current).forEach(clearTimeout);
    speechTimers.current = {};
    setSpeaking({});
    setPending(false);
  }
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
        hear(e.data, listening.current, markSpeaking);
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
      resetVoice();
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
    resetVoice();
    setRecovering(false);
    setBusy(false);
  }
  useEffect(
    () => () => {
      clearTimeout(retry.current);
      socket.current?.close();
      socket.current = null;
      resetVoice();
    },
    [],
  );
  async function toggleMic(enabled, me) {
    if (enabled) {
      mute();
      clearTimeout(speechTimers.current[me]);
      delete speechTimers.current[me];
      setSpeaking((prev) => ({ ...prev, [me]: false }));
      send("mic", { on: false });
      return;
    }
    if (!window.isSecureContext)
      return toast(
        "Voice chat needs HTTPS or localhost. Open the secure game link.",
      );
    if (!navigator.mediaDevices?.getUserMedia)
      return toast("This browser doesn’t support microphone access.");
    setPending(true);
    try {
      if (
        await talk(
          socket.current,
          () => markSpeaking(me),
          () => {
            send("mic", { on: false });
            toast("Microphone disconnected. Tap Unmute mic to try again.");
          },
        )
      )
        send("mic", { on: true });
    } catch (error) {
      mute();
      toast(
        error.name === "NotAllowedError"
          ? "Allow microphone access in site settings, then tap Unmute mic."
          : "Microphone unavailable. Check your input device and try again.",
      );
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
    speaking,
    toggleListen: () => {
      listening.current = !listening.current;
      if (!listening.current) silenceVoice();
      setListen(listening.current);
    },
  };
}
