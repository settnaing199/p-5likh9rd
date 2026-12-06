/* Dev-only test data for planner.html. Open planner.html?data=worst (or demo,
 * empty, one, many) to load a fixture instead of your saved layouts. Fixture
 * edits are kept under their own storage key, so real layouts are never
 * touched. Without ?data= this file does nothing. */
(function () {
  "use strict";
  const STATES = [["demo", "Demo data"], ["worst", "Worst case"], ["empty", "Empty"], ["one", "One"], ["many", "200 items"]];
  const param = new URLSearchParams(location.search).get("data");
  if (!STATES.some(([k]) => k === param)) return;
  const P = Planner;
  const it = (id, name, kind, floor, x, y, w, d, rot = 0, extra = {}) => ({ id, name, kind, floor, x, y, w, d, rot, ...extra });
  const wallId = (f, label) => P.walls(P.LEVELS[f], f).find(w => w.label === label).id;
  const one = (name, items, walls) => ({ v: 1, current: name, layouts: { [name]: { items, ...(walls ? { walls } : {}) } } });

  function worst() {
    const current = "Option B — walk-in shower, vanity moved to the rear wall (contractor's version, Dec 6)";
    const items = [
      // f1 bath: long name, Burmese name, fractional sizes
      it("w1", "Elongated comfort-height toilet, Kohler Highline (from the showroom)", "toilet", "f1", 40, 18, 20, 30, 180),
      it("w2", "ရေချိုးကန်", "tub", "f1", 0, 18, 60, 30, 270),
      it("w3", "Vanity 30½\"", "sink", "f1", 60, 75.5, 30.5, 21.5),
      // f1 living/dining/kitchen, now one open space
      it("w4", "TV", "box", "f1", 60, 384, 60, 16),
      it("w5", "Grandma's armchair <the green one> & ottoman", "sofa", "f1", 10, 430, 32, 34, 90),
      it("w6", "Sectional sofa", "sofa", "f1", 30, 520, 112, 86, 180),
      it("w7", "Rug 10×8", "rug", "f1", 30, 470, 120, 96, 0, { soft: true }),
      it("w8", "Floor vent", "box", "f1", 150, 400, 4, 10),
      it("w9", "Custom box", "box", "f1", 0, 300, 360, 24),           // typed 30' meaning 30"
      it("w10", "", "box", "f1", 120, 300, 24, 24),                    // name lost in a hand-edited export
      ...[0, 1, 2, 3, 4, 5].map(i => it("c" + i, "Dining chair", "chair", "f1", 40 + i * 20, 250, 18, 20)),
      // f1 side strip: waiting items with long names
      it("w11", "Dresser from the old apartment (measure again before moving)", "box", "f1", 253, 30, 60, 18),
      it("w12", "Benachrichtigungseinstellungen-Schrank", "box", "f1", 268, 80, 30, 24),
      // f2: exactly one item
      it("w13", "Queen bed", "bed", "f2", 60, 420, 60, 80),
    ];
    const walls = {
      added: [
        { id: "a1", floor: "f2", o: "v", t: 4.5, at: 100, px: 102.25, py: 160 },
        { id: "a2", floor: "f2", o: "h", t: 4.5, at: 150, px: 60, py: 152.25 },
      ],
      removed: [wallId("f1", "Living Room ↔ Dining Area"), wallId("f1", "Dining Area ↔ Kitchen")],
      doors: [], removedDoors: [],
    };
    const s = one(current, items, walls);
    for (const n of ["House today", "1", "Option C (Nunez quote $75K)", "Option D: open kitchen + island, no dining wall, move fridge to the basement stairs side",
      "Bath 2 — clawfoot stays", "ကြိုးစားကြည့်ရန်", "Copy of Copy of Option B", "Option E", "Option F", "Option G", "Option H"])
      s.layouts[n] = { items: P.currentItems() };
    return s;
  }

  function many() {
    const items = P.currentItems();
    for (let i = 0; i < 200; i++) {
      const col = i % 9, row = Math.floor(i / 9);
      items.push(it("m" + i, "Dining chair " + (i + 1), "chair", "f1", 2 + col * 19.5, 106 + row * 23, 18, 20));
    }
    return one("200 chairs", items);
  }

  const FIX = {
    demo: () => one("House today", P.currentItems()),
    empty: () => one("Blank", []),
    one: () => one("One sofa", [it("o1", "Sofa", "sofa", "f1", 47, 588, 84, 36, 180)]),
    worst, many,
  };
  window.PlannerFixture = { key: param, data: FIX[param] };

  addEventListener("DOMContentLoaded", () => {
    const bar = document.createElement("div");
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Test data");
    bar.style.cssText = "position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:10;display:flex;gap:2px;" +
      "padding:3px;background:#e9e9e9;border-radius:9px;font:12px system-ui,sans-serif;box-shadow:0 1px 3px rgba(0,0,0,.12)";
    for (const [k, label] of STATES) {
      const b = document.createElement("button");
      b.textContent = label;
      b.setAttribute("aria-pressed", k === param);
      b.style.cssText = "border:0;border-radius:6px;padding:4px 10px;cursor:pointer;font:inherit;color:#222;" +
        (k === param ? "background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.12)" : "background:none");
      b.onclick = () => { const u = new URL(location.href); u.searchParams.set("data", k); location.href = u; };
      bar.append(b);
    }
    document.body.append(bar);
  });
})();
