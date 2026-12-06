# Austin St planner

The layout planner for 61-32 Austin St. See `../AGENTS.md` for the layout of the repo and `public/agents.md` for the agent API.

- `src/core.ts` – types, cleaning of incoming data, geometry helpers over `../planner-core.js`
- `src/store.ts` – the Yjs document (layouts, items, lights, walls), undo, files and copy links
- `src/sync.ts` – rooms: IndexedDB persistence, peer-to-peer sync, presence
- `src/templates.ts` – starting points for new plans and layouts
- `src/api.ts` – `window.planner`, the API for agents
- `src/agent.ts` – UI SDK agent bridge, WebMCP, the "Floor plan" component
- `src/Files.tsx` (the list of files), `src/App.tsx`, `src/Plan.tsx`, `src/Panel.tsx` – the interface; `src/diff.ts` – what differs between two files
