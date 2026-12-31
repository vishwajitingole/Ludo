import { useRef, useState, useEffect } from "react";
import { hear, mute, talk, silenceVoice } from "./audio";

export function useOnline({ setRoom, toast, onDrop, onThrow, onJoin }) {
  const [ping, setPing] = useState(null);
  const socket = useRef(),
    retry = useRef(),
    listening = useRef(true);
  const [busy, setBusy] = useState(false),
    [recovering, setRecovering] = useState(false);
  const [listen, setListen] = useState(true),
    [pending, setPending] = useState(false);
  const [speaking, setSpeaking] = useState({});
  const speechTimers = useRef({});
  const [bubbles, setBubbles] = useState({});
  const bubbleTimers = useRef({});
  function clearBubble(i) {
    if (!bubbleTimers.current[i]) return;
    clearTimeout(bubbleTimers.current[i]);
    delete bubbleTimers.current[i];
    setBubbles((prev) => ({ ...prev, [i]: null }));
  }
  function showBubble(i, text) {
    clearTimeout(bubbleTimers.current[i]);
    const id = setTimeout(() => clearBubble(i), 2700);
    bubbleTimers.current[i] = id;
    setBubbles((prev) => ({ ...prev, [i]: { text, id } }));
  }
  const mutedRef = useRef(new Set());
  const [mutedPlayers, setMutedPlayers] = useState(mutedRef.current);
  function togglePlayer(i, name) {
    const next = new Set(mutedRef.current);
    if (!next.delete(i)) {
      next.add(i);
      silenceVoice(i);
      toast(name + " muted for you");
    } else toast(name + " unmuted for you");
    mutedRef.current = next;
    setMutedPlayers(next);
  }
  function clearSpeaking(i) {
    const timers = speechTimers.current;
    if (!timers[i]) return;
    clearTimeout(timers[i]);
    delete timers[i];
    setSpeaking((prev) => ({ ...prev, [i]: false }));
  }
  function markSpeaking(i) {
    const timers = speechTimers.current;
    if (!timers[i]) setSpeaking((prev) => ({ ...prev, [i]: true }));
    clearTimeout(timers[i]);
    timers[i] = setTimeout(() => clearSpeaking(i), 350);
  }
  function resetParticipants() {
    Object.values(bubbleTimers.current).forEach(clearTimeout);
    bubbleTimers.current = {};
    setBubbles({});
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
  function roomToken(code) {
    return (
      sessionStorage.getItem("room-" + code) ||
      localStorage.getItem("room-" + code)
    );
  }
  function saveRoomToken(code, token) {
    sessionStorage.setItem("room-" + code, token);
    localStorage.setItem("room-" + code, token);
  }
  function clearRoomToken(code) {
    sessionStorage.removeItem("room-" + code);
    localStorage.removeItem("room-" + code);
  }
  function connect(options, attempt = 0) {
    clearTimeout(retry.current);
    if (!attempt) {
      setPing(null);
      mutedRef.current = new Set();
      setMutedPlayers(mutedRef.current);
      setBusy(true);
    }
    const s = new WebSocket(
      location.origin.replace("http", "ws") + "/api/ludo",
    );
    socket.current = s;
    s.binaryType = "arraybuffer";
    let current, pulse;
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
        options.recovery ||
        (options.type !== "create" ? roomToken(options.code) : null);
      pulse = setInterval(() => {
        if (socket.current === s) send("ping", { time: Date.now() });
      }, 5000);
      send(options.type, { ...options, token });
    };
    s.onmessage = (e) => {
      if (socket.current !== s) return;
      if (typeof e.data !== "string") {
        hear(e.data, listening.current, mutedRef.current, markSpeaking);
        return;
      }
      const r = JSON.parse(e.data);
      clearTimeout(limit);
      if (r.pong) return setPing(Date.now() - r.pong);
      if (r.error) return fail(r.error);
      if (r.joined != null) return onJoin();
      if (r.to != null)
        return onThrow(r.from, r.to, r.to === current?.i, r.item);
      if (r.reaction) return showBubble(r.from, r.reaction);
      r.players.forEach((p, i) => {
        if (!p || p.bot) clearBubble(i);
        if (!p?.mic) {
          clearSpeaking(i);
          silenceVoice(i);
        }
        // A vacant lobby seat can be filled by a different person.
        if (!p && mutedRef.current.has(i)) {
          mutedRef.current = new Set(mutedRef.current);
          mutedRef.current.delete(i);
          setMutedPlayers(mutedRef.current);
        }
      });
      if (
        current &&
        r.messages?.length &&
        r.messages.at(-1)?.id !== current.messages?.at(-1)?.id
      ) {
        const m = r.messages.at(-1);
        toast(m.name + ": " + m.text);
      }
      if (r.players[r.i]?.afk && current?.players[current.i]?.mic) mute();
      if (!current && options.type === "resume" && r.g?.winner === null)
        toast("Welcome back! You’re in control again.");
      current = r;
      if (r.token) saveRoomToken(r.code, r.token);
      setBusy(false);
      setRecovering(false);
      setRoom({
        ...r,
        deadline: r.remaining != null ? Date.now() + r.remaining : null,
      });
    };
    s.onclose = (event) => {
      clearInterval(pulse);
      clearTimeout(limit);
      if (socket.current !== s) return;
      resetParticipants();
      if ([4003, 4004].includes(event.code)) {
        if (current) onDrop(current.code);
        return fail(
          event.code === 4003 ? "Removed by the host" : "Room closed",
        );
      }
      if (event.code === 4001) {
        if (current) onDrop(current.code);
        return fail("This seat is open in another tab.");
      }
      const canRetry = current?.g || attempt || roomToken(options.code);
      if (!canRetry || (!current && attempt >= 5)) {
        if (current) onDrop(current.code);
        return fail("Connection lost. Try joining again.");
      }
      setRecovering(true);
      const count = current ? 1 : attempt + 1;
      retry.current = setTimeout(
        () =>
          connect(
            {
              type: options.type === "watch" ? "watch" : "resume",
              code: current?.code || options.code,
              ...(current ? { name: options.name, face: options.face } : {}),
            },
            count,
          ),
        Math.min(4000, 500 * 2 ** (count - 1)),
      );
    };
  }
  function leave(code) {
    clearTimeout(retry.current);
    if (code) clearRoomToken(code);
    send("leave");
    socket.current?.close();
    socket.current = null;
    resetParticipants();
    setRecovering(false);
    setBusy(false);
  }
  useEffect(
    () => () => {
      clearTimeout(retry.current);
      socket.current?.close();
      socket.current = null;
      resetParticipants();
    },
    [],
  );
  async function toggleMic(enabled, me) {
    if (enabled) {
      mute();
      clearSpeaking(me);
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
    ping,
    connect,
    send,
    leave,
    busy,
    recovering,
    toggleMic,
    togglePlayer,
    mutedPlayers,
    pending,
    listen,
    speaking,
    bubbles,
    toggleListen: () => {
      listening.current = !listening.current;
      if (!listening.current) silenceVoice();
      setListen(listening.current);
    },
  };
}
