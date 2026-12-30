import React from "react";
import { Mic, MicOff, VolumeX, AudioLines } from "lucide-react";

export function micState(connection, player, i) {
  if (connection.recovering || !player.mic) return "Muted";
  return connection.speaking[i] ? "Speaking" : "Mic on";
}

// Your button controls capture. A different seat controls only that
// participant's incoming audio on this device.
export function VoiceButton({ room, connection, i }) {
  const player = room.players[i];
  const self = room.i === i;
  const quiet = !self && connection.mutedPlayers.has(i);
  const state = micState(connection, player, i);
  const label = self
    ? player.mic
      ? "Mute my microphone"
      : "Unmute my microphone"
    : (quiet ? "Unmute " : "Mute ") + player.name + " for me";
  const Icon =
    state === "Muted"
      ? MicOff
      : quiet
        ? VolumeX
        : state === "Speaking"
          ? AudioLines
          : Mic;
  return (
    <button
      type="button"
      className={"voice-button" + (quiet ? " silenced" : "")}
      data-status={state}
      disabled={connection.recovering || (self && connection.pending)}
      aria-label={label}
      aria-pressed={self ? !!player.mic : quiet}
      title={player.name + " · " + state + " · " + label}
      onClick={() =>
        self
          ? connection.toggleMic(player.mic, i)
          : connection.togglePlayer(i, player.name)
      }
    >
      <Icon
        className={state === "Muted" ? "mic-off" : "mic-on"}
        aria-hidden="true"
      />
    </button>
  );
}

export function Speakers({ room, connection }) {
  const active = room.players.filter(
    (p, i) => p?.mic && connection.speaking[i],
  );
  if (!active.length) return null;
  return (
    <div className="speakers" role="status">
      <AudioLines aria-hidden="true" />
      <div>
        Speaking
        <strong>
          {active
            .map((p) => (p === room.players[room.i] ? "You" : p.name))
            .join(", ")}
        </strong>
      </div>
    </div>
  );
}
