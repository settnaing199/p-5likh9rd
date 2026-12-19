/* Geometry, house data and catalog for the house layout planner.
 * Units: inches. Plan coordinates: x from the left interior wall (facing the
 * house from the street), y downward from the rear, so the street side is at
 * the bottom like the CubiCasa plans. House numbers come from
 * Blender/build_house.py (feet, x across, y from the front wall). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Planner = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const YMAX = 52;            // feet; plan y = (YMAX - y) * 12
  const EXT = 0.5;            // exterior wall, feet
  const W = 14.917;           // interior width, feet

  // ---------------------------------------------------------------- lengths
  function fmtLen(inches) {
    const half = Math.round(inches * 2) / 2;
    const ft = Math.floor(half / 12);
    let rem = half - ft * 12;
    const whole = Math.floor(rem);
    const frac = rem - whole ? "½" : "";
    return ft ? `${ft}' ${whole}${frac}"` : `${whole}${frac}"`;
  }

  function parseLen(str) {
    const s = String(str).replace(/(\d)½/g, "$1.5").trim().toLowerCase().replace(/feet|foot|ft/g, "'")
      .replace(/inches|inch|in/g, '"').replace(/\s+/g, " ");
    let m = s.match(/^(\d+(?:\.\d+)?)\s*'\s*(?:(\d+(?:\.\d+)?)\s*"?)?$/);
    if (m) return +m[1] * 12 + (m[2] ? +m[2] : 0);
    m = s.match(/^(\d+(?:\.\d+)?)\s*"?$/);
    if (m) return +m[1];
    return null;
  }

  // ---------------------------------------------------------------- rects
  function footprint(it) {
    const side = it.rot % 180 !== 0;
    return { x: it.x, y: it.y, w: side ? it.d : it.w, h: side ? it.w : it.d };
  }

  function rotateItem(it) {
    const f = footprint(it);
    const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
    const n = { ...it, rot: (it.rot + 90) % 360 };
    const g = footprint(n);
    n.x = cx - g.w / 2;
    n.y = cy - g.h / 2;
    return n;
  }

  function overlaps(a, b) {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  }

  function contains(r, x, y) {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  // Check each neighbor separately, even when another touches part of the same side.
  function sideGap(a, b) {
    const dx = Math.max(a.x - b.x - b.w, b.x - a.x - a.w);
    const dy = Math.max(a.y - b.y - b.h, b.y - a.y - a.h);
    return Math.min(dx, dy) < 0 ? Math.max(0, dx, dy) : Infinity;
  }

  /* Clear distance from rect to the room walls or the nearest rect in the
   * way on each side. Only rects that share a span with rect block it. */
  function gaps(rect, room, others) {
    const g = {
      left: rect.x - room.x, right: room.x + room.w - (rect.x + rect.w),
      top: rect.y - room.y, bottom: room.y + room.h - (rect.y + rect.h),
    };
    for (const o of others) {
      const vSpan = o.y < rect.y + rect.h && rect.y < o.y + o.h;
      const hSpan = o.x < rect.x + rect.w && rect.x < o.x + o.w;
      if (vSpan && !hSpan) {
        if (o.x + o.w <= rect.x) g.left = Math.min(g.left, rect.x - (o.x + o.w));
        else if (o.x >= rect.x + rect.w) g.right = Math.min(g.right, o.x - (rect.x + rect.w));
      }
      if (hSpan && !vSpan) {
        if (o.y + o.h <= rect.y) g.top = Math.min(g.top, rect.y - (o.y + o.h));
        else if (o.y >= rect.y + rect.h) g.bottom = Math.min(g.bottom, o.y - (rect.y + rect.h));
      }
    }
    return g;
  }

  function snapRect(rect, room, tol) {
    let { x, y } = rect;
    if (Math.abs(x - room.x) <= tol) x = room.x;
    else if (Math.abs(room.x + room.w - (x + rect.w)) <= tol) x = room.x + room.w - rect.w;
    if (Math.abs(y - room.y) <= tol) y = room.y;
    else if (Math.abs(room.y + room.h - (y + rect.h)) <= tol) y = room.y + room.h - rect.h;
    return { x, y };
  }

  function roomAt(level, x, y) {
    return level.rooms.find(r => contains(r, x, y)) || null;
  }

  function collisions(items) {
    const hard = items.filter(i => !i.soft);
    const hit = new Set();
    for (let i = 0; i < hard.length; i++)
      for (let j = i + 1; j < hard.length; j++)
        if (overlaps(footprint(hard[i]), footprint(hard[j]))) {
          hit.add(hard[i].id); hit.add(hard[j].id);
        }
    return hit;
  }

  // ---------------------------------------------------------------- house
  // feet box (x0, x1, y0, y1) in house coords -> plan rect in inches
  const box = (x0, x1, y0, y1) => ({
    x: +(x0 * 12).toFixed(2), y: +((YMAX - y1) * 12).toFixed(2),
    w: +((x1 - x0) * 12).toFixed(2), h: +((y1 - y0) * 12).toFixed(2),
  });
  const door = (x0, x1, y0, y1) => box(x0, x1, y0, y1);
  const win = (axis, at, a, b, sill = 2.5) => ({
    ...(axis === "x" ? box(at, at + EXT, a, b) : box(a, b, at, at + EXT)), sill: sill * 12 });
  const room = (name, x0, x1, y0, y1, label = true) =>
    ({ name, label, ...box(x0, x1, y0, y1) });

  const LEVELS = {
    b: {
      name: "Basement",
      blocks: [box(-EXT, W + EXT, 9.25 - EXT, 43.917), box(-EXT, 8.5, 43.417, 51.25)],
      rooms: [room("Basement", 0, W, 9.25, 43.417), room("Basement Room", 0, 8, 43.917, 50.75)],
      doors: [door(3.3, 5.4, 43.417, 43.917)],
      windows: [win("x", W, 23, 25.5, 4.5), win("x", W, 35.5, 38, 4.5), win("y", 43.417, 10, 13, 4.5)],
      holes: [],
    },
    f1: {
      name: "1st floor",
      blocks: [box(-EXT, W + EXT, -EXT, 43.917), box(-EXT, 8.5, 43.417, 51.25)],
      rooms: [
        room("Living Room", 0, W, 0, 20), room("Dining Area", 0, W, 20.375, 33.458),
        room("Kitchen", 0, W, 33.833, 43.417), room("Bath", 0, 8, 43.917, 50.75),
      ],
      doors: [
        door(6, 9, -EXT, 0), door(5, 10.4, 20, 20.375), door(2.9, 5.6, 33.458, 33.833),
        door(2.3, 4.8, 43.417, 43.917), door(8, 8.5, 47.4, 49.9),
      ],
      windows: [
        win("y", -EXT, 0.6, 5), win("y", -EXT, 9.9, 14.3), win("x", W, 3.3, 7.5),
        win("x", W, 16.3, 19.3), win("x", W, 26, 30.5), win("x", W, 36, 39.8),
        win("x", -EXT, 1, 7), win("y", 43.417, 9.2, 11.7, 3.5), win("y", 50.75, 2.3, 4.3, 4.5),
      ],
      holes: [],
    },
    f2: {
      name: "2nd floor",
      blocks: [box(-EXT, W + EXT, 6.292, 43.917), box(1.6, 13.3, 5.292, 6.792)],
      rooms: [
        room("Primary Bedroom", 0, W, 6.792, 18.125),
        room("Window Alcove", 2.1, 12.8, 5.792, 6.792, false),
        // the hall is L-shaped: the stairwell side, and a strip beside the two closets at its front end
        room("Hall", 0, 5.833, 22.6, 33.458), room("Hall", 2.9, 5.833, 18.5, 22.6, false),
        room("Closet", 0, 2.4, 18.5, 19.6, false), room("Linen Closet", 0, 2.4, 19.95, 22.3, false),
        room("Bedroom 2", 6.25, W, 18.5, 28),
        room("Bath 2", 6.25, W, 28.375, 33.458), room("Rear Bedroom", 2.917, W, 33.833, 43.417),
        room("Closet", 0, 2.542, 36, 43.417, false), room("Closet", 0, 2.542, 33.833, 35.6, false),
      ],
      doors: [
        door(3.2, 5.6, 18.125, 18.5), door(0.3, 2.1, 18.125, 18.5), door(2.4, 2.9, 20.3, 22),
        door(5.833, 6.25, 25, 27.5), door(5.833, 6.25, 29.5, 31.8),
        door(3.2, 5.6, 33.458, 33.833), door(0.3, 2.2, 33.458, 33.833), door(2.542, 2.917, 38.6, 40.8),
      ],
      windows: [
        win("y", 5.292, 3, 5.6), win("y", 5.292, 6.1, 8.7), win("y", 5.292, 9.2, 11.8),
        win("x", W, 22, 24.5), win("x", W, 30, 32, 4), win("x", -EXT, 31, 33),
        win("y", 43.417, 4, 6.5), win("y", 43.417, 10, 12.5),
      ],
      holes: [box(0, 2.8, 22.6, 30.4)],
    },
  };

  // ---------------------------------------------------------------- interior walls
  // geometry id, so it survives room lists changing around it
  const gid = (key, r) => `${key}:${[r.x, r.y, r.w, r.h].map(v => +v.toFixed(1)).join(",")}`;

  /* Interior walls are the strips between two rooms that face each other
   * across a 1-8" gap over at least a foot. Id = "<floor>:x,y,w,h". */
  function walls(level, key) {
    const out = [], R = level.rooms;
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
      const A = R[i], B = R[j];
      const ox0 = Math.max(A.x, B.x), ox1 = Math.min(A.x + A.w, B.x + B.w);
      const oy0 = Math.max(A.y, B.y), oy1 = Math.min(A.y + A.h, B.y + B.h);
      const [t, b] = A.y < B.y ? [A, B] : [B, A], gy = b.y - (t.y + t.h);
      const [l, r] = A.x < B.x ? [A, B] : [B, A], gx = r.x - (l.x + l.w);
      const base = { rooms: [i, j], label: `${A.name} ↔ ${B.name}` };
      let s = null;
      if (ox1 - ox0 >= 12 && gy >= 1 && gy <= 8) s = { x: ox0, y: t.y + t.h, w: ox1 - ox0, h: gy };
      else if (oy1 - oy0 >= 12 && gx >= 1 && gx <= 8) s = { x: l.x + l.w, y: oy0, w: gx, h: oy1 - oy0 };
      if (s) out.push({ ...base, ...s, id: gid(key, s) });
    }
    return out;
  }

  const idRect = id => { const [x, y, w, h] = id.split(":")[1].split(",").map(Number); return { x, y, w, h }; };
  const within = (a, b, e = 0.6) => a.x >= b.x - e && a.y >= b.y - e && a.x + a.w <= b.x + b.w + e && a.y + a.h <= b.y + b.h + e;
  /* A wall piece is removed when it lies inside a removed strip, so a removal
   * survives the neighbouring room being split into smaller pieces. */
  function isRemoved(key, removed, w) {
    return removed.some(id => id.startsWith(key + ":") && within(w, idRect(id)));
  }

  /* The open space around rect once some walls are removed: start from the
   * room under rect's center and grow through each removed wall whose next
   * room spans rect on that side. */
  function effectiveRoom(level, key, removed, rect) {
    const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2, R = level.rooms;
    const gone = walls(level, key).filter(w => isRemoved(key, removed, w));
    let i = R.findIndex(r => contains(r, cx, cy));
    if (i < 0) { const w = gone.find(w => contains(w, cx, cy)); if (w) i = w.rooms[0]; }
    if (i < 0) return null;
    const e = { ...R[i] }, inside = new Set([i]);
    for (let grew = true; grew;) {
      grew = false;
      for (const w of gone) {
        const k = w.rooms.find(n => !inside.has(n)), have = w.rooms.find(n => inside.has(n));
        if (k === undefined || have === undefined) continue;
        const O = R[k];
        const spansX = O.x <= rect.x && O.x + O.w >= rect.x + rect.w;
        const spansY = O.y <= rect.y && O.y + O.h >= rect.y + rect.h;
        if (w.w >= w.h && spansX) {            // horizontal wall: grow up or down
          const y0 = Math.min(e.y, O.y), y1 = Math.max(e.y + e.h, O.y + O.h);
          e.y = y0; e.h = y1 - y0;
        } else if (w.h > w.w && spansY) {      // vertical wall: grow left or right
          const x0 = Math.min(e.x, O.x), x1 = Math.max(e.x + e.w, O.x + O.w);
          e.x = x0; e.w = x1 - x0;
        } else continue;
        inside.add(k); grew = true;
      }
    }
    if (inside.size > 1) e.name = [...inside].map(n => R[n].name).join(" + ");
    return e;
  }

  /* Added walls run straight across the room their anchor (px, py) is in,
   * splitting it in two. o = "h" (runs left-right) or "v"; at = the wall's
   * top or left edge; t = thickness. Each half keeps at least a foot. */
  function splitRooms(rooms, added) {
    rooms = rooms.map(r => ({ ...r, finishKeys: [r.name] }));
    const placed = [];
    for (const a of added) {
      const i = rooms.findIndex(r => contains(r, a.px, a.py));
      if (i < 0) continue;
      const r = rooms[i], t = a.t;
      // Each side follows its divider when moved and inherits the parent's finish.
      const half = side => ({ ...r, name: r.name + " (" + side + ")",
        finishKeys: ["@" + a.id + ":" + side, ...r.finishKeys] });
      if ((a.o === "h" ? r.h : r.w) < 24 + t) continue;      // no room for a foot on each side
      if (a.o === "h") {
        const at = Math.min(Math.max(a.at, r.y + 12), r.y + r.h - 12 - t);
        rooms.splice(i, 1, { ...half("rear"), h: at - r.y },
          { ...half("front"), y: at + t, h: r.y + r.h - at - t });
        placed.push({ id: a.id, o: "h", x: r.x, y: at, w: r.w, h: t, min: r.y + 12, max: r.y + r.h - 12 - t });
      } else {
        const at = Math.min(Math.max(a.at, r.x + 12), r.x + r.w - 12 - t);
        rooms.splice(i, 1, { ...half("left"), w: at - r.x },
          { ...half("right"), x: at + t, w: r.x + r.w - at - t });
        placed.push({ id: a.id, o: "v", x: at, y: r.y, w: t, h: r.h, min: r.x + 12, max: r.x + r.w - 12 - t });
      }
    }
    return { rooms, placed };
  }

  function floorFinish(floor, room, choices = {}) {
    for (const key of room.finishKeys) {
      const value = choices[floor + ":" + key];
      if (value) return value;
    }
    return floor === "b" ? "concrete" : /bath|kitchen/i.test(room.name) ? "tile" : "carpet";
  }

  /* One floor as a layout has it: added walls split rooms, doors added or
   * taken away. edits = { added, removed, doors, removedDoors }. */
  function buildLevel(key, edits = {}) {
    const base = LEVELS[key], on = a => a.floor === key;
    const { rooms, placed } = splitRooms(base.rooms, (edits.added || []).filter(on));
    const gone = new Set(edits.removedDoors || []);
    // a door in an added wall is stored as (wall, offset along it, width) so it moves with the wall
    const own = (edits.doors || []).filter(on).map(d => {
      if (!d.wall) return d;
      const w = placed.find(p => p.id === d.wall);
      if (!w) return null;                                   // its wall is gone, so is the door
      const len = w.o === "h" ? w.w : w.h, dw = Math.min(d.dw, len), off = Math.min(Math.max(d.off, 0), len - dw);
      return w.o === "h" ? { ...d, x: w.x + off, y: w.y, w: dw, h: w.h } : { ...d, x: w.x, y: w.y + off, w: w.w, h: dw };
    }).filter(Boolean);
    const removed = edits.removed || [];
    // a door in a removed wall has nothing to hang in; it comes back with the wall
    const hung = d => !removed.some(id => id.startsWith(key + ":") && within(d, idRect(id)));
    const doors = base.doors.filter(d => !gone.has(gid(key, d))).map(d => ({ ...d, id: gid(key, d), base: true }))
      .concat(own).filter(hung);
    return { ...base, key, rooms, doors, added: placed, removed };
  }

  // Solid wall footprints left after cutting the same openings as the plan.
  function wallBlocks(level) {
    const open = walls(level, level.key).filter(w => isRemoved(level.key, level.removed, w));
    let solids = level.blocks;
    for (const cut of [...level.rooms, ...open, ...level.doors, ...level.windows]) {
      solids = solids.flatMap(r => {
        const x = Math.max(r.x, cut.x), y = Math.max(r.y, cut.y);
        const right = Math.min(r.x + r.w, cut.x + cut.w), bottom = Math.min(r.y + r.h, cut.y + cut.h);
        if (right <= x || bottom <= y) return [r];
        return [
          { ...r, h: y - r.y }, { ...r, y: bottom, h: r.y + r.h - bottom },
          { x: r.x, y, w: x - r.x, h: bottom - y },
          { x: right, y, w: r.x + r.w - right, h: bottom - y },
        ].filter(b => b.w > .02 && b.h > .02);
      });
    }
    return solids;
  }

  /* Open spaces: rooms joined through removed walls, with a size when the
   * result is a plain rectangle and square feet otherwise. */
  function spaces(level) {
    const R = level.rooms, parent = R.map((_, i) => i);
    const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
    const gone = walls(level, level.key).filter(w => isRemoved(level.key, level.removed, w));
    for (const w of gone) parent[find(w.rooms[0])] = find(w.rooms[1]);
    const groups = new Map();
    R.forEach((r, i) => { const k = find(i); groups.set(k, [...(groups.get(k) || []), i]); });
    return [...groups.values()].map(ids => {
      const rs = ids.map(i => R[i]);
      const ws = gone.filter(w => ids.includes(w.rooms[0]));
      const x0 = Math.min(...rs.map(r => r.x)), y0 = Math.min(...rs.map(r => r.y));
      const x1 = Math.max(...rs.map(r => r.x + r.w)), y1 = Math.max(...rs.map(r => r.y + r.h));
      const area = [...rs, ...ws].reduce((a, r) => a + r.w * r.h, 0);
      const big = rs.reduce((a, r) => r.w * r.h > a.w * a.h ? r : a);
      return {
        name: rs.map(r => r.name).join(" + "), label: rs.some(r => r.label),
        x: x0, y: y0, w: x1 - x0, h: y1 - y0, rect: Math.abs((x1 - x0) * (y1 - y0) - area) < 1,
        lw: Math.abs((x1 - x0) * (y1 - y0) - area) < 1 ? x1 - x0 : big.w,   // room for the label
        sqft: area / 144, cx: rs.length > 1 && Math.abs((x1 - x0) * (y1 - y0) - area) < 1 ? (x0 + x1) / 2 : big.x + big.w / 2,
        cy: rs.length > 1 && Math.abs((x1 - x0) * (y1 - y0) - area) < 1 ? (y0 + y1) / 2 : big.y + big.h / 2,
      };
    });
  }

  /* A door opening of width dw in wall, centred on (px, py) along it. */
  function doorIn(wall, px, py, dw) {
    if (wall.w >= wall.h) {
      const x = Math.min(Math.max(px - dw / 2, wall.x), wall.x + wall.w - dw);
      return { x, y: wall.y, w: Math.min(dw, wall.w), h: wall.h };
    }
    const y = Math.min(Math.max(py - dw / 2, wall.y), wall.y + wall.h - dw);
    return { x: wall.x, y, w: wall.w, h: Math.min(dw, wall.h) };
  }

  // ---------------------------------------------------------------- catalog
  // w = width across the item's front, d = depth front-to-back (inches).
  const CATALOG = [
    ["Bedroom", [
      ["Twin bed", "bed", 38, 75], ["Full bed", "bed", 54, 75], ["Queen bed", "bed", 60, 80],
      ["King bed", "bed", 76, 80], ["Crib", "bed", 28, 52], ["Nightstand", "box", 20, 16],
      ["Dresser", "box", 60, 18], ["Wardrobe", "box", 40, 24], ["Desk", "desk", 48, 24],
    ]],
    ["Living", [
      ["Sofa", "sofa", 84, 36], ["Loveseat", "sofa", 60, 36], ["Armchair", "sofa", 32, 34],
      ["Coffee table", "table", 48, 24], ["TV console", "tv", 60, 16],
      ["Bookshelf", "box", 32, 12], ["Rug 8×5", "rug", 96, 60], ["Rug 10×8", "rug", 120, 96],
    ]],
    ["Dining", [
      ["Table, 4 seat", "table", 48, 30], ["Table, 6 seat", "table", 72, 36],
      ["Round table 42\"", "round", 42, 42], ["Dining chair", "chair", 18, 20],
      ["Side chair", "sidechair", 18, 18], ["Coffee counter", "coffee", 42, 16],
      ["Shoe bench", "shoebench", 48, 16], ["Boot tray", "tray", 28, 15],
    ]],
    ["Kitchen", [
      ["Fridge 36\"", "fridge", 36, 30], ["Fridge 30\"", "fridge", 30, 30],
      ["Range 30\"", "range", 30, 26], ["Dishwasher", "dishwasher", 24, 24],
      ['Integrated fridge 30"', "fridge", 30, 24], ['Microwave base 24"', "microwave", 24, 24],
      ['Prep drawers 36"', "drawers", 36, 24], ['Tray pullout 12"', "cabinet", 12, 24],
      ['Waste pullout 18"', "cabinet", 18, 24], ['Sink base 30"', "sink", 30, 24],
      ["Breakfast ledge", "ledge", 78, 15], ["Counter stool", "stool", 16, 16],
      ["Sink base 36\"", "sink", 36, 24], ["Base cabinet 24\"", "cabinet", 24, 24],
      ["Base cabinet 36\"", "cabinet", 36, 24], ["Pantry tall 24\"", "cabinet", 24, 24],
      ["Island", "cabinet", 72, 36],
    ]],
    ["Standing showers", [
      ["Shower 32×32", "shower", 32, 32], ["Shower 36×36", "shower", 36, 36],
      ["Corner shower 36×36", "neo", 36, 36], ["Corner shower 42×42", "neo", 42, 42],
      ["Shower 48×36", "shower", 48, 36], ["Walk-in 60×36", "walkin", 60, 36],
      ["Shower 60×30 (in tub spot)", "shower", 60, 30],
    ]],
    ["Tubs", [
      ["Tub 54×30", "tub", 54, 30], ["Tub 60×30", "tub", 60, 30], ["Tub 60×32", "tub", 60, 32],
      ["Tub 66×32", "tub", 66, 32], ["Soaking tub 72×36", "tub", 72, 36],
      ["Freestanding tub 60×30", "freetub", 60, 30], ["Clawfoot tub 67×30", "freetub", 67, 30],
    ]],
    ["Bath & laundry", [
      ["Toilet", "toilet", 20, 28], ["Toilet, compact", "toilet", 18, 26],
      ["Toilet, elongated", "toilet", 20, 30], ["Toilet, wall-hung", "toilet", 15, 21],
      ["Vanity 24\"", "sink", 24, 21], ["Vanity 30\"", "sink", 30, 21], ["Vanity 36\"", "sink", 36, 21],
      ["Vanity 48\"", "sink", 48, 21], ["Pedestal sink", "sink", 22, 18],
      ["Washer", "washer", 27, 30], ["Dryer", "washer", 27, 30],
    ]],
    ["Other", [["Custom box", "box", 24, 24], ["Radiator", "radiator", 36, 9]]],
  ];

  // ---------------------------------------------------------------- house today
  // (name, kind, floor, x0, x1, y0, y1 feet, rot, extra)
  const F2 = "f2", F1 = "f1", B = "b";
  const CURRENT = [
    ["Stairs", "stairs", F1, 0, 2.7, 20.6, 30.4, 0, { locked: true }],
    ["Stairwell", "stairs", F2, 0, 2.8, 22.6, 30.4, 0, { locked: true }],
    ["Base cabinets", "cabinet", F1, 5.9, W - 2, 33.833, 35.833, 180],
    ["Pantry tower", "cabinet", F1, W - 2, W, 33.833, 35.833, 180],
    ["Range", "range", F1, 0, 2.2, 36, 38.5, 270],
    ["Fridge", "fridge", F1, 0, 2.4, 38.7, 41.6, 270],
    ["Tub (bath 1)", "tub", F1, 0, 2.5, 44, 49, 270],
    ["Toilet (bath 1)", "toilet", F1, 2.8, 4.3, 44, 46.4, 180],
    ["Vanity (bath 1)", "sink", F1, 3, 5, 48.9, 50.75, 0],
    ["Radiator", "radiator", F1, 0, 0.8, 8.5, 11.5, 270],
    ["Radiator", "radiator", F1, W - 0.8, W, 12, 15.5, 90],
    ["Radiator", "radiator", F1, W - 0.8, W, 30.8, 33, 90],
    ["Radiator", "radiator", F1, 9.2, 11.7, 42.6, 43.4, 0],
    ["Clawfoot tub", "tub", F2, 9.3, W, 31, 33.4, 0],
    ["Vanity (bath 2)", "sink", F2, 6.3, 8, 31.6, 33.4, 0],
    ["Toilet (bath 2)", "toilet", F2, 6.3, 7.8, 28.4, 30.6, 180],
    ["Radiator", "radiator", F2, 0.3, 3, 6.8, 7.6, 180],
    ["Radiator", "radiator", F2, W - 0.8, W, 21.8, 24.7, 90],
    ["Radiator", "radiator", F2, 4, 6.5, 42.6, 43.4, 0],
    ["Radiator", "radiator", F2, W - 0.8, W, 28.6, 30.6, 90],
    ["Steam boiler", "round", B, 1, 4, 10, 13, 180],
    ["Water heater", "round", B, 4.6, 6.4, 10, 11.8, 0],
  ];

  // kinds that can stand in for each other in the "Change to" list
  const FAMILY = { drawers: "cabinet", tub: "bath", freetub: "bath", shower: "bath", neo: "bath", walkin: "bath",
    sofa: "seat", chair: "seat", sidechair: "seat", table: "table", round: "table", desk: "table" };
  const family = kind => FAMILY[kind] || kind;
  function alternatives(kind) {
    return CATALOG.flatMap(([, list]) => list).filter(e => family(e[1]) === family(kind));
  }

  /* Replace an item with a catalog entry in place: same rotation, still
   * touching whichever walls it touched, otherwise centered where it was. */
  function swapItem(it, [name, kind, w, d], room) {
    const of = footprint(it), g = gaps(of, room, []);
    const n = { ...it, name, kind, w, d };
    delete n.ht;
    delete n.soft;
    if (kind === "rug") n.soft = true;
    const nf = footprint(n), touch = v => v <= 0.5;
    n.x = touch(g.left) ? room.x : touch(g.right) ? room.x + room.w - nf.w : of.x + (of.w - nf.w) / 2;
    n.y = touch(g.top) ? room.y : touch(g.bottom) ? room.y + room.h - nf.h : of.y + (of.h - nf.h) / 2;
    return n;
  }

  // typical heights (inches) so a window only counts when the item reaches its sill
  const HEIGHT = { tv: 22, sidechair: 33, coffee: 36, shoebench: 18, tray: 1, bed: 25, sofa: 34, chair: 34, table: 30, round: 30, desk: 30, box: 30, rug: 0,
    toilet: 30, sink: 34, tub: 20, freetub: 24, shower: 80, neo: 80, walkin: 80, fridge: 70,
    range: 36, ledge: 36, dishwasher: 36, microwave: 36, drawers: 36, stool: 25, cabinet: 36, washer: 38, radiator: 26, stairs: 96 };
  // Older plan exports stored TV stands as plain boxes.
  const isTV = it => it.kind === "tv" || (it.kind === "box" && /^tv (console|stand)$/i.test(it.name));
  const screenWidth = it => Math.min(48, it.w * .9);
  const height = it => it.ht != null ? it.ht
    : isTV(it) ? 22
    : it.kind === "sink" && /^Sink base/i.test(it.name) ? 36
    : /wardrobe|bookshelf|pantry/i.test(it.name) ? 84 : HEIGHT[it.kind] ?? 30;

  /* What's wrong with each placed item on a built floor: overlapping another
   * item, sticking out of the rooms, or in front of a window it's taller
   * than the sill of. Rugs never count; radiators belong under windows. */
  function problems(level, items) {
    const out = new Map(), add = (id, why) => out.set(id, [...(out.get(id) || []), why]);
    const hard = items.filter(i => !i.soft);
    for (const id of collisions(hard)) add(id, "overlaps another item");
    for (const it of hard) {
      const f = footprint(it), room = effectiveRoom(level, level.key, level.removed, f);
      if (!room || !within(f, room, 0.5)) add(it.id, "sticks out of the room or the house");
      if (it.kind === "radiator") continue;
      const ht = height(it) + (isTV(it) ? 3 + screenWidth(it) * 9 / 16 : 0), near = { x: f.x - 1, y: f.y - 1, w: f.w + 2, h: f.h + 2 };
      if (level.windows.some(w => ht > w.sill && overlaps(near, w))) add(it.id, `blocks a window (${ht}″ tall)`);
    }
    return out;
  }

  // ---------------------------------------------------------------- lights & outlets
  /* Points on the plan, separate from furniture: { id, layer: "light" | "outlet",
   * floor, x, y (inches), k = status, f = type, name, notes, src, h = height text }. */
  const LIGHT_TYPES = { flush: "Ceiling light", ceiling: "Ceiling light", fan: "Ceiling fan / light",
    pendant: "Pendant", chandelier: "Chandelier", recessed: "Recessed / wafer light", sconce: "Wall sconce",
    strip: "Under-cabinet strip", exhaust: "Exhaust fan + light", exterior: "Outdoor light",
    flood: "Motion flood light", panel: "LED panel", bulb: "Bare-bulb fixture", switch: "Wall switch" };
  // Illustrative light sources. Drop in inches, half-beam angle in degrees,
  // penumbra fraction and PCF radius approximate each diffuser.
  const ceilingFixtures = {
    flush:       { drop: 4,  angle: 73, edge: .72, softness: 3.4, power: 17000 },
    recessed:    { drop: 1,  angle: 32, edge: .38, softness: 1.2, power: 18500 },
    pendant:     { drop: 24, angle: 49, edge: .42, softness: 1.8, power: 11000 },
    chandelier:  { drop: 22, angle: 76, edge: .66, softness: 3.2, power: 15500 },
    fan:         { drop: 14, angle: 70, edge: .62, softness: 2.8, power: 14500 },
    panel:       { drop: 3,  angle: 71, edge: .75, softness: 4.5, power: 20000 },
    exhaust:     { drop: 3,  angle: 58, edge: .6, softness: 2.5, power: 11000 },
    bulb:        { drop: 6,  angle: 78, edge: .46, softness: 1, power: 10500 },
  };
  function ceilingType(p) {
    const key = p.f === "ceiling" ? "flush" : p.f;
    return p.layer === "light" && !p.out && p.k !== "switch" && p.k !== "newswitch" &&
      Object.hasOwn(ceilingFixtures, key) ? key : null;
  }
  const OUTLET_TYPES = { duplex: "Outlet", gfci: "GFCI outlet", amp20: "20 A appliance outlet",
    outdoor: "Outdoor GFCI", usb: "USB outlet" };
  const STATUS = {
    light: { have: "Existing", replace: "Existing, replace or repair", verify: "Not seen, check it",
      add: "Suggested new", switch: "Existing switch", newswitch: "New switch" },
    outlet: { seen: "Existing", fix: "Existing, needs fixing", verify: "Probably there, check it", add: "Suggested new" },
  };
  const ELEC_CATALOG = [
    ["Lights", [["Ceiling light", "light", "flush"], ["Ceiling fan", "light", "fan"], ["Pendant", "light", "pendant"],
      ["Chandelier", "light", "chandelier"], ["Recessed / wafer", "light", "recessed"], ["Wall sconce", "light", "sconce"],
      ["Under-cabinet strip", "light", "strip"], ["Exhaust fan", "light", "exhaust"], ["Outdoor light", "light", "exterior"],
      ["Wall switch", "light", "switch"]]],
    ["Outlets", [["Outlet", "outlet", "duplex"], ["GFCI outlet", "outlet", "gfci"], ["20 A appliance outlet", "outlet", "amp20"],
      ["Outdoor GFCI", "outlet", "outdoor"], ["USB outlet", "outlet", "usb"]]],
  ];
  const DEFAULT_H = { switch: "About 48 in", sconce: "About 6 ft", exterior: "About 6 ft", duplex: "Low",
    usb: "Low", gfci: "About 42 in", amp20: "About 42 in", outdoor: "About 18 in" };
  function newPoint([name, layer, f], floor, x, y, id) {
    return { id, layer, floor, x, y, f, name, notes: "", src: "", h: DEFAULT_H[f] || "Ceiling",
      k: f === "switch" ? "newswitch" : "add", ...(f === "outdoor" || f === "exterior" ? { out: true } : {}) };
  }

  const ELEC_FLOORS = { "Floor 1": "f1", "Floor 2": "f2", Basement: "b" };
  /* The electrical plan page's data (house feet) as plan points. */
  function electricalToday(data) {
    const pts = [];
    for (const [layer, src] of [["outlet", data.OUTLETS], ["light", data.LIGHTS]])
      for (const [fl, list] of Object.entries(src)) for (const e of list) pts.push({
        id: "e-" + e.id, layer, floor: ELEC_FLOORS[fl], k: e.k,
        f: e.f || (e.out ? "outdoor" : /GFCI/.test(e.t) ? "gfci" : "duplex"),
        x: +(e.x * 12).toFixed(1), y: +((YMAX - e.y) * 12).toFixed(1),
        name: e.t, notes: e.d || "", src: e.s || "", h: e.h || "", ...(e.out ? { out: true } : {}),
      });
    return pts;
  }

  /* Mounting height in inches from text like "Low", "About 48 in",
   * "About 6 ft 6 in"; null when unknown or behind something. */
  function mountHeight(h) {
    h = String(h || "");
    if (/behind/i.test(h)) return null;
    const ft = h.match(/(\d+(?:\.\d+)?)\s*ft(?:\s*(\d+)\s*in)?/i);
    if (ft) return +ft[1] * 12 + (+ft[2] || 0);
    const inch = h.match(/(\d+(?:\.\d+)?)\s*in/i);
    return inch ? +inch[1] : /low/i.test(h) ? 12 : null;
  }

  // appliances stand in front of their own outlet; radiators are fixed, not placed
  // things that use the outlet behind them (or sit on pipes, not wiring), so it isn't "hidden"
  const PLUGGED = new Set(["fridge", "range", "dishwasher", "microwave", "washer", "radiator", "stairs"]);
  const plugsIn = it => isTV(it) || PLUGGED.has(it.kind) || /\b(tv|nightstand|desk|lamp)\b/i.test(it.name);
  /* Outlets a placed item stands in front of and is taller than. */
  function elecProblems(pts, items) {
    const out = new Map();
    for (const p of pts) {
      if (p.layer !== "outlet" || p.out) continue;
      const oh = mountHeight(p.h); if (oh === null) continue;
      const over = items.find(it => !it.soft && !plugsIn(it) && height(it) > oh &&
        contains(grow(footprint(it), 2), p.x, p.y));
      if (over) out.set(p.id, [`hidden behind the ${over.name}`]);
    }
    return out;
  }
  const grow = (r, m) => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m });

  /* Named open spaces on a built floor with no light (switches don't count). */
  function darkRooms(level, pts) {
    const lit = new Set();
    for (const p of pts) {
      if (p.layer !== "light" || p.f === "switch") continue;
      const r = roomAt(level, p.x, p.y); if (r) lit.add(r.name);
    }
    return spaces(level).filter(s => s.label && !s.name.split(" + ").some(n => lit.has(n))).map(s => s.name);
  }

  function currentItems() {
    return CURRENT.map(([name, kind, floor, x0, x1, y0, y1, rot, extra], i) => {
      const f = box(x0, x1, y0, y1);
      const side = rot % 180 !== 0;
      return {
        id: `cur${i}`, name, kind, floor, rot, x: f.x, y: f.y,
        w: side ? f.h : f.w, d: side ? f.w : f.h, ...(extra || {}),
      };
    });
  }

  return {
    fmtLen, parseLen, footprint, rotateItem, overlaps, contains, gaps, sideGap, snapRect,
    roomAt, collisions, LEVELS, CATALOG, currentItems, alternatives, swapItem, walls, effectiveRoom, splitRooms, floorFinish, buildLevel, wallBlocks, spaces, doorIn, gid,
    isRemoved, problems, height, idRect, within,
    isTV, screenWidth, ceilingFixtures, ceilingType, LIGHT_TYPES, OUTLET_TYPES, STATUS, ELEC_CATALOG, newPoint, electricalToday, mountHeight, elecProblems, darkRooms,
  };
});
