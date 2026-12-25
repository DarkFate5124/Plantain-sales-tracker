# How the code is organised
- `db/`: numbered SQL files. All money and stock rules live in these functions. Never edit one that has run; add a new file.
- `server/`: login, and the list of functions and views the browser may use (`app.ts`).
- `web/`: screens. `api.tsx` resends an unconfirmed save with the same ID, so it isn't recorded twice.
- `tests/`: `db.mjs` checks money and stock rules; `server.ts` checks access.

## Errors
The server writes one JSON line per unexpected error. Read them in Render under Logs.
