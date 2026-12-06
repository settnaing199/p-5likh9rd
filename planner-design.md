# Austin St layout planner — design

## Why
Plan the renovation and furnishing of 61-32 Austin St at real size: try where
toilets, showers, tubs, kitchen pieces and furniture go before paying for it.

## Goals
- To-scale plan of Basement, Floor 1, Floor 2 (interior faces, feet + inches).
- Drag-and-drop furniture, appliances and bath fixtures with exact sizes.
- Edit any item's width/depth (inches), rotate, duplicate, delete, rename.
- Live measurement: selected item shows its distance to the nearest wall on
  each side; snap to walls / 1" grid.
- Several named layouts ("Current", "Option A: shower") saved in the browser,
  switchable; export/import as a JSON file so nothing is lost.
- Second priority: move interior walls (drag a wall, its rooms resize, readout
  in ft/in).

## Non-goals
- 3D, materials, costs, electrical (the outlet page covers that).
- Arbitrary new wall drawing / angled walls.

## Anti-goals
- Measurements that drift from the real house. Every wall, door, window and
  existing fixture comes from `Blender/build_house.py` (LEVELS, stairs,
  FIXTURES), so the planner and the Blender model agree.

## Approaches
- **A. One HTML file, SVG, no install (picked).** Fast, matches real numbers,
  same look as the outlet page; can also be published as a private link.
- B. React/Vite project: room to grow, but setup and installs for no gain now.
- C. Floorplanner / Sweet Home 3D: polished, but the house must be redrawn by
  hand and drifts from the Blender model.

## Design
- File: `austin-st-site/planner.html`, plain JS + SVG; 1 SVG unit = 1 inch.
- House data: the LEVELS/FIXTURES numbers copied from build_house.py (feet,
  converted to inches). Existing fixtures load as movable items in the
  "Current" layout; radiators, stairs, boiler/water heater shown as items too
  (stairs locked by default).
- Catalog (left): Bedroom (twin 38×75, full 54×75, queen 60×80, king 76×80,
  nightstand, dresser), Living (sofa 84×36, loveseat, armchair, coffee table,
  TV console), Dining (tables 4/6-seat, round 42", chair), Kitchen (fridge 36×30,
  range 30×26, dishwasher 24×24, sink base, base cab 24/30/36, island),
  Bath (toilet 20×28, vanity 24/30/36/48, tub 60×30, shower 36×36, 48×36,
  60×32, washer/dryer 27×30), plus "Custom box".
- Canvas (center): pan/zoom, floor tabs, doors/windows drawn, item labels with
  size. Arrow keys nudge 1" (Shift = 12"), R rotates 90°, Delete removes.
- Inspector (right): name, W×D in inches, x/y position, rotation, wall gaps.
- Persistence: localStorage per layout + JSON export/import.

## Left to the builder
Visual styling details, catalog icon shapes, exact snap thresholds.
