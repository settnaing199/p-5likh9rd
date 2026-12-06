# 61-32 Austin St site

GitHub Pages site for the house at 61-32 Austin St, served from `main` at the repo root.

| Path | What |
| --- | --- |
| `index.html` | Electrical walkthrough of the house (lights and outlets, room by room) |
| `planner/` | **Built** layout planner. Don't edit; it's generated from `app/` |
| `app/` | The planner's source: React + UI SDK + Yjs, built with Vite |
| `planner-core.js` | House geometry, catalog and checks, shared by `app/`, `planner.html` and the tests |
| `planner-electrical.js` | Lights and outlets copied from `index.html` |
| `planner.html` | The original single-file planner, kept for now |
| `tests/` | `node --test tests/*.js` |

## Working on the planner

```sh
cd app && npm install
npm run dev       # http://localhost:5173
npm run build     # writes ../planner/, commit it with the source
```

Rebuild and commit `planner/` after changing `app/src` or `planner-core.js`.

## Using the planner as an agent

Open the planner and read `planner/agents.md` (also served next to the app). In the page, `window.planner.help()` lists the API; the UI SDK bridge (`window.uiAgent`) and WebMCP expose the same actions.

## How sharing works

No server. Each plan is a "room" in the link (`#room=…`); browsers with the link sync directly (WebRTC via Trystero over public Nostr relays, encrypted with the room id) and keep their own copy in IndexedDB. `#template=<id>` opens a new plan of your own from a template; `#copy=…` carries a snapshot.
