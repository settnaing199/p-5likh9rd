# Austin St planner: guide for AI agents

The planner is a floor plan of 61-32 Austin St (Queens): three floors (basement `b`, 1st floor `f1`, 2nd floor `f2`), with furniture, lights, outlets and walls. A plan is like a folder of docs: it holds several **files** (options such as "Open kitchen"). The page shows the list of files, and opening one shows it in the editor. The API calls files **layouts**.

Edits go into a shared document. Everyone with the plan's link sees them live, and **Undo** takes them back, so an agent's changes are as safe as a person's.

## Three ways in

1. **`window.planner`** in the page: plain functions that return plain data. Start with `planner.help()`.
2. **UI SDK agent bridge**: `uiAgent.snapshot()` lists the page's controls (floor, layout, mode, inspector fields) and a **Floor plan** component whose actions are the `planner` functions below:
   ```js
   await uiAgent.act({ steps: [{ ref: "Floor plan", action: "addItem", args: [{ catalog: "Sofa", room: "Living Room" }] }] })
   ```
   Each step's `result` is the function's return value.
3. **WebMCP**: in a browser with `document.modelContext`, the same `snapshot`, `act` and `query` tools are registered for the browser's own agent.

## Units and positions

- Lengths are inches (`42`) or text (`"3' 6\""`, `"42in"`, `"2.5 ft"`).
- Inside a room, `x` is measured from the room's **left** wall and `y` from its **rear** wall, facing the house from the street. Leave both out to centre something in the room.
- Plan coordinates (what `state()` returns) are inches from the plan origin; `rooms(floor)` gives every room's rectangle in them. `y` grows toward the street.
- `rot` is 0, 90, 180 or 270. At 0 an item's back is toward the rear of the house.

## Functions

| Read | Returns |
| --- | --- |
| `state(floor?)` | The current layout: items, lights/outlets (`points`), wall changes, selection |
| `layouts()` | Every layout's id and name |
| `rooms(floor?)` | Rooms on a floor with size and area |
| `catalog()` | Furniture (name, kind, w, d) and light/outlet types |
| `templates()` | Starting points for new layouts |
| `check(floor?)` | Items that overlap, stick out or block windows; rooms with no light; outlets behind furniture |
| `compare(a, b?)` | What differs between two layouts, floor by floor |

| Change | Example |
| --- | --- |
| `addItem(spec)` | `addItem({ catalog: "Queen bed", room: "Primary Bedroom", y: 0 })` or `{ name, kind, w, d, room \| x+y, rot, floor }` |
| `moveItem(ref, to)` | `moveItem("Sofa", { room: "Living Room", x: 6, y: 30 })` |
| `updateItem(ref, patch)` | `updateItem("Sofa", { w: 90, rot: 90, name: "Sectional" })` |
| `rotateItem(ref)`, `removeItem(ref)` | `ref` is an id, or a name that matches one item |
| `addPoint(spec)` | `addPoint({ type: "Ceiling light", room: "Kitchen", status: "add" })` |
| `updatePoint(ref, patch)`, `removePoint(ref)` | patch: `name`, `type`, `status`, `height`, `notes`, `room`/`x`/`y` |
| `removeWall(label, floor?)`, `restoreWall(label, floor?)` | `removeWall("Dining Area ↔ Kitchen", "f1")` (labels from the error message or `state()`) |
| `addWall({ room, orientation, at, floor? })` | `orientation` `"h"` runs left to right, `"v"` front to back; `at` from the rear/left wall |
| `newLayout(name, { from?, template? })` | A copy of the current layout, another one, or a template |
| `useLayout(name)` opens a file, `showFiles()` shows the list, `renameLayout(name)`, `deleteLayout(name?)`, `resetLayout()` | |
| `setFloor(floor)`, `setMode("furniture" \| "electrical" \| "walls")`, `select(ref)` | Show something to the person |
| `undo()`, `redo()` | |
| `shareLink()`, `copyLink()`, `exportPlan()`, `importPlan(json)` | Room link, a link carrying a copy, the plan as JSON |

Errors are plain sentences that say what would work, for example the rooms on that floor when a room name isn't found.

## Light and outlet statuses

Lights: `have` existing, `replace` existing but needs replacing, `verify` not seen, `add` suggested new, `switch` existing switch, `newswitch` new switch. Outlets: `seen`, `fix`, `verify`, `add`. They come from the electrical walkthrough of the house (`../index.html`).

## Good habits

- Read `state()` and `check()` before and after a change, and tell the person what you changed.
- Make a new layout (`newLayout`) for a big idea rather than reworking theirs.
- Items marked `locked` (the stairs) can't move.

## Files

A plan file (`exportPlan()`, or **Download all** on the files page) is:

```json
{ "app": "austin-st-planner", "v": 2, "layouts": [{ "name": "…", "items": [], "elec": [], "walls": { "added": [], "removed": [], "doors": [], "removedDoors": [] } }] }
```

`importPlan()` (**Open from computer**) adds those layouts as files. Item: `{ id, name, kind, floor, x, y, w, d, rot, soft?, locked? }` with `x, y` the top-left of its footprint. Point: `{ id, layer: "light" | "outlet", floor, x, y, k, f, name, notes, src, h }` with `x, y` its centre.
