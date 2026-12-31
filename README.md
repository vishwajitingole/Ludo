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

Use the layers button to switch between 3D and top view. Devices without WebGL 2 use a top-down canvas board.

The die tumbles for two seconds before revealing the result. Roll a six to leave base. If there’s only one legal move, the game makes it for you after the die settles. Your pawns at the same spot count as one choice, including those still in base. If you have a choice, tap a glowing pawn or use Tab and Enter. If no pawn can move, the turn passes as soon as the result appears.

Stars protect all pawns on that square. Landing on opponents on other shared squares returns them to base. Sixes, captures and exact finishes give another roll. A third consecutive six ends your turn. Open Stats for rolls, sixes, captures and the last six moves.

Online, you have 30 seconds by default to roll or choose between moves. If the timer expires a bot takes over until you tap **Take back control**. Dropped connections have a five-second grace period after the server detects the disconnect. A bot covers disconnected seats. The browser retries interrupted matches automatically with the microphone off. Use Rejoin room in the lobby or reopen the invite in the same browser profile to reclaim your seat. Keep your site data intact. If everyone leaves an unfinished match, the server pauses it for up to 10 minutes. After a win all connected players can vote for a rematch. A new round begins when everyone agrees.

On smaller phones, tap **Players** to open the player list. Tap the tomato beside a player to throw it at them. Everyone sees the splat on the target’s avatar. The target also gets a half-second red splash over their screen. Local pass-and-play shows it on the shared screen.

In online games, open **Chat** to send an emoji or a quick phrase. Each message appears beside the sender’s avatar on the board. Different players can react at the same time.

## Game settings

- **Rules** controls bot skill, timed turns including 10-second Blitz, extra turns, safe stars and the capture requirement. Start squares remain safe. Players without a required capture circle again. With four or six players, alternating seats can play as two teams. Each teammate must reach the goal. Tournament play is a race to three round wins.
- **Room** shows the QR invite, latency, chat and private seat recovery code. Move devices by opening the invite and selecting **Recover a seat or watch**. Enter your private code and tap **Join room**. This transfers control and rotates the key. Never post your key in chat. Spectators can read room messages and follow the board. The host can lock new arrivals, transfer hosting, remove seats or add bots before starting.
- **Throws** selects a tomato, egg, slipper, flowers, heart or water balloon. Each has a distinct impact sound. The target icon marks your most recent captor. On compact screens access these options from the gear.
- **Profile** controls photos, board themes, celebrations, move confirmation, vibration and hidden-tab notifications. Notification and vibration support varies by browser. Install from a supporting browser on HTTPS or localhost.
- **History** stores up to 40 completed matches in the browser. Step through turns with Replay. The leaderboard groups friends by name. Luck measures the share of sixes. MVP scoring awards five points per pawn home, two per capture and three for finishing the match.

## Sound and voice

The game speaker toggles sound effects independently of voice chat. Vite bundles the original six clips and five throw effects from `src/public`.

| Event             | File                           |
| ----------------- | ------------------------------ |
| Dice roll         | `u_qpfzpydtro-dice-142528.mp3` |
| Capture           | `when_dicekillsapawn.mp3`      |
| Pawn reaches home | `whenonepawngetsin.mp3`        |
| Match won         | `winsong.mp3`                  |
| Tomato impact     | `tomatosquish.mp3`             |
| Player joins      | `joined.mp3`                   |

A winning move plays the victory clip in place of the usual home sound. The tomato squish plays when the tomato hits its target, and the join tune plays for everyone in a waiting room when a new player takes a seat. Both can overlap other sounds. Starting another game, leaving or muting stops playback.

In online rooms your mic starts muted. Tap your avatar’s mic or **Unmute mic** to speak. Tap again to stop microphone capture. A crossed-out mic means muted. A green ring and waveform identify each active speaker, and phones also show speaker names at the top.

Tap another player’s mic to silence or restore their voice just for you. The headphones button controls all incoming voices. Microphone access requires HTTPS or localhost and browser permission. The server relays 16 kHz mono PCM over the room socket without recording it. Voice has no end-to-end encryption.

## Hosting

For play on a trusted LAN, use `HOST=0.0.0.0 PORT=3099 npm start` and share the host computer's LAN address. For remote play, use a persistent Node process behind HTTPS with WebSocket upgrades to `/api/ludo` and the original Host header preserved.

Use a single server with a persistent writable directory. Set LUDO_DATA to a private path outside the web root (default ~/.ludo-data). Snapshots of unfinished matches contain private seat keys, names and avatars. Keep this directory private. On startup the server restores snapshots saved within the last 10 minutes. Waiting rooms, voice, chat and completed games are excluded. If writing fails the server logs a warning and continues in memory. The included Vercel configuration is for demos. Separate instances and connection timeouts can interrupt online play. Room codes are shared invitations. Use trusted groups since there are no accounts.

## Tests

- `npm test` runs rules and game simulations.
- `node recovery-test.mjs` verifies a server restart, spectator permissions, seat transfers and host controls.
- After building, `node reconnect.mjs` runs an isolated Chrome match with chat, five throw sounds and recovery after bot takeover.
- With the server on port 3099, `node multiplayer.mjs` checks turn progression, automatic moves, reactions and seat recovery with six clients.
- `node check.mjs` uses installed Chrome with simulated microphones. It checks desktop and touch layouts, two-way voice delivery, speaker indicators, individual and global mute controls, local saves, board interaction, the 2D fallback and MP3 playback including tomato timing and the waiting-room join tune. Screenshots go to `/tmp`.
