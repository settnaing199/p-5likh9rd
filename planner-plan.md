# Austin St layout planner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A to-scale drag-and-drop floor planner for 61-32 Austin St (planner.html).
**Architecture:** Pure geometry + house data in `planner-core.js` (UMD, works in browser and Node), UI in `planner.html` (plain JS + SVG, 1 unit = 1 inch). Plan coordinates: x = inches from left interior wall, y = inches down from the rear (house y flipped so the street is at the bottom, like the CubiCasa plans).
**Tech Stack:** HTML/SVG/vanilla JS, `node --test` for core tests. No installs.
**Spec:** `planner-design.md`

## Global Constraints
- House geometry copied from `Blender/build_house.py` LEVELS / stairs / FIXTURES (feet → inches, `ft * 12`), plan y = `(52 - y_ft) * 12`.
- Rotation is clockwise in 90° steps; at rot 0 an item's back faces the rear (top).
- Lengths shown as feet-inches to the nearest ½" (e.g. `14' 11"`, `20' 4½"`).
- Not a git repo: no commits.

## Review Focus
1. Rotating an item near a wall must keep it inside the plan (re-clamp to room). Test: `rotateItem` keeps center.
2. Typing `5'3"`, `63`, `5' 3`, `5.25'` in a size box all mean 63". Test: `parseLen`.
3. Gaps must ignore items on other floors and the item itself. Test: `gaps`.
4. Saved data from an older version or a bad import must not wipe layouts. UI: import validates `layouts` object before replacing.
5. Rugs don't count as collisions. Test: `collisions` skips `soft` items.

---

### Task 1: Core geometry + house data
**Files:** Create `planner-core.js`, `tests/planner-core.test.js`
**Produces:** `fmtLen(in) -> string`, `parseLen(str) -> number|null`, `footprint(item) -> {x,y,w,h}`, `rotateItem(item) -> item`, `gaps(rect, room, others) -> {left,right,top,bottom}`, `snapRect(rect, room, tol) -> {x,y}`, `overlaps(a,b) -> bool`, `roomAt(level, x, y) -> room|null`, `collisions(items) -> Set<id>`, `LEVELS` (per floor: rooms, blocks, doors, windows, holes in plan inches), `CATALOG`, `currentItems() -> item[]`.
- [ ] Tests: `fmtLen(179) === "14' 11\""`, `fmtLen(244.5) === "20' 4½\""`; `parseLen` cases above; Living Room is 179 × 240; `footprint` swaps w/d at 90; `gaps` with one blocking item; `snapRect` within 3"; `collisions` ignores soft.
- [ ] Run `node --test tests/` → FAIL, implement, → PASS.

### Task 2: Planner UI
**Files:** Create `planner.html`
**Consumes:** everything from Task 1.
- [ ] Floor tabs, SVG walls (blocks dark, rooms light, doors/windows), room labels with sizes.
- [ ] Catalog sidebar: click or drag onto plan adds item; glyphs per kind.
- [ ] Select/drag (1" grid, snap 3" to room walls), arrows 1"/Shift 12", R rotate, D duplicate, Delete; pan/zoom/fit.
- [ ] Inspector: name, W/D (parseLen), editable wall distances, dimension lines to nearest obstacle, red outline on collision.
- [ ] Layouts in localStorage: new (copy), rename, delete, reset to current house, export/import JSON.
- [ ] Verify in browser: screenshot each floor, drag, rotate, reload persists.
