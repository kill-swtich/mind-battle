# Mind Battle

A real-time four-digit number guessing game built with React, Vite, Socket.IO, and Express.

## Run locally

```bash
npm install
npm run dev
npm run server
```

Open `http://localhost:5173`. The Socket.IO server runs on `http://localhost:3001`.

Copy `.env.example` to `.env` and replace the development values before deployment.

## Tests

```bash
npm test
npm run build
```

The game engine test suite covers all five required feedback examples, repeated digits, and invalid number lengths.

## Multiplayer modes

- **Random Match** pairs available players into simultaneous 1-v-1 matches.
- **Private Room** supports one host and up to nine additional players (10 total). The room owner starts the match after players join.

## Offline modes

- **Nearby Friend** uses two devices connected to the same local Wi-Fi network.
- **CPU** runs locally and does not require the backend.
- **Local Wi-Fi**: run `npm run dev -- --host 0.0.0.0`, then open the network address printed by Vite on both devices connected to the same Wi-Fi network. Browser networking must permit the host and port through the local firewall.

## Online modes

The backend provides Socket.IO matchmaking, private rooms, server-side secret storage, turn control, and duplicate-aware feedback verification. MongoDB variables are defined for deployment, but the in-memory server mode is suitable for local development.

Production deployments require HTTPS for microphone features. Configure `CLIENT_ORIGIN`, `VITE_SERVER_URL`, `MONGODB_URI`, and `JWT_SECRET` in the environment.

## Voice limitations

Microphone audio and browser speech recognition depend on HTTPS and OS/browser permission support. The UI provides manual fallbacks when those APIs are unavailable.

## Build

```bash
npm run build
npm run preview
```
