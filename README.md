# LudoPop

A 3D Ludo game for two to six players. Play against bots, share a screen, or invite friends to a room with voice chat. The React and Three.js client and the Express WebSocket server use one origin.

## Run locally

Use Node.js 22 or newer with npm.

```sh
npm ci
npm run build
PORT=3099 npm start
```

Open [LudoPop on localhost](http://127.0.0.1:3099). The default port without `PORT` is 3000. Rebuild after client changes and restart the server after backend changes. The build goes into `dist`. Both the local entry point and `api/ludo.js` use the same server from `backend/hub.js`.

## Pick a game

- **Vs Bots** fills the remaining seats with computer opponents.
- **Local** lets two to six people enter names and take turns on one device. Local and bot games share one automatic save in this browser. Resume from the lobby before starting another game on this device.
- **Online** lets the host pick the number of seats and game mode. Tap the room code to copy an invite link, or share the six digits. Start when everyone is ready. Open seats fill with bots.

Choose **Classic** to race all four pawns home or **Sprint** to win with the first pawn home. Two players start across from one another. Five or six use a round board. Match the face beside each colored base to the player list. The yellow ring marks the active turn. If someone already has your chosen face, the room assigns the next available face.

## How to play

Use the layers button to switch between 3D and top view. Devices without WebGL 2 use a top-down canvas board. Roll a six to leave base. Tap a glowing pawn to move, or use Tab and Enter to select a legal pawn. When only one move is possible, the **Move pawn** button also works. Stars protect all pawns on that square. Landing on opponents on other shared squares returns them to base. Sixes, captures and exact finishes give another roll. A third consecutive six ends your turn. Open Stats for rolls, sixes, captures and the last six moves.

Each online roll or move gets 30 seconds. After that, the server plays the action for you. A bot covers disconnected seats. The browser retries interrupted matches automatically with the microphone off. You can also rejoin the same room from the original tab. The host can start a rematch after a win.

On smaller phones, tap **Players** to open the player list. Tap the tomato beside a player to throw it at them. In online games, open Chat to send a reaction or short preset phrase.

## Sound and voice

The game speaker toggles sound effects independently of voice chat. The four files in `src/public` are bundled by Vite.

| Event             | File                           |
| ----------------- | ------------------------------ |
| Dice roll         | `u_qpfzpydtro-dice-142528.mp3` |
| Capture           | `when_dicekillsapawn.mp3`      |
| Pawn reaches home | `whenonepawngetsin.mp3`        |
| Match won         | `winsong.mp3`                  |

A winning move plays the victory clip in place of the usual home sound. Starting another game, leaving or muting stops playback.

In online rooms the mic starts muted. Tap **Unmute mic** in the waiting room or during play to speak to the other players. A green ring around a face shows voice activity. **Mute mic** stops microphone capture. The headphones button independently silences incoming voices. Microphone access requires HTTPS or localhost and browser permission. The server relays 16 kHz mono PCM over the room socket without recording it. Voice has no end-to-end encryption.

## Hosting

For play on a trusted LAN, use `HOST=0.0.0.0 PORT=3099 npm start` and share the host computer's LAN address. For remote play, use a persistent Node process behind HTTPS with WebSocket upgrades to `/api/ludo` and the original Host header preserved.

Room state lives in one process. A restart clears all rooms. When all players lose connection during a match, the server keeps it for 45 seconds. Leaving explicitly as the last player closes the room. The included Vercel configuration is for demos. Separate instances and connection timeouts can interrupt online play. Room codes are shared invitations. Use trusted groups since there are no accounts.

## Tests

- `npm test` runs rules and game simulations.
- With the server on port 3099, `node multiplayer.mjs` checks six clients, reactions and seat recovery.
- `node check.mjs` uses installed Chrome with a simulated microphone. It checks desktop and touch layouts, two-way voice delivery, both mute controls, local saves, board interaction, the 2D fallback and MP3 playback. Screenshots go to `/tmp`.
