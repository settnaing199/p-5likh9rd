const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../planner-core.js");

test("fmtLen shows feet-inches to the half inch", () => {
  assert.equal(P.fmtLen(179), "14' 11\"");
  assert.equal(P.fmtLen(244.5), "20' 4½\"");
  assert.equal(P.fmtLen(8), "8\"");
  assert.equal(P.fmtLen(24), "2' 0\"");
});

test("parseLen accepts the usual ways of writing a length", () => {
  for (const s of ["63", "5'3\"", "5' 3", "5'3", "5.25'", "5 ft 3 in", "63\"", "63in"]) {
    assert.equal(P.parseLen(s), 63, s);
  }
  assert.equal(P.parseLen("30.5"), 30.5);
  assert.equal(P.parseLen("abc"), null);
  assert.equal(P.parseLen(""), null);
  assert.equal(P.parseLen("-4"), null);
});

test("house geometry comes from the Blender numbers", () => {
  const lr = P.LEVELS.f1.rooms.find(r => r.name === "Living Room");
  assert.equal(lr.w, 179);
  assert.equal(lr.h, 240);
  // street side is at the bottom: living room sits below the kitchen
  const k = P.LEVELS.f1.rooms.find(r => r.name === "Kitchen");
  assert.ok(k.y < lr.y);
  assert.equal(Object.keys(P.LEVELS).join(), "b,f1,f2");
});

test("footprint swaps width and depth when turned sideways", () => {
  const it = { x: 0, y: 0, w: 60, d: 30, rot: 90 };
  assert.deepEqual(P.footprint(it), { x: 0, y: 0, w: 30, h: 60 });
  assert.deepEqual(P.footprint({ ...it, rot: 180 }), { x: 0, y: 0, w: 60, h: 30 });
});

test("rotateItem turns 90° clockwise around the center", () => {
  const r = P.rotateItem({ x: 10, y: 20, w: 60, d: 30, rot: 0 });
  assert.equal(r.rot, 90);
  assert.deepEqual(P.footprint(r), { x: 25, y: 5, w: 30, h: 60 });
  assert.equal(P.rotateItem({ x: 0, y: 0, w: 2, d: 2, rot: 270 }).rot, 0);
});

test("gaps measure to the room walls and to items in the way", () => {
  const room = { x: 0, y: 0, w: 100, h: 100 };
  const rect = { x: 40, y: 40, w: 20, h: 20 };
  const blocker = { x: 70, y: 45, w: 10, h: 10 };   // right of rect, overlaps vertically
  const offside = { x: 0, y: 0, w: 10, h: 10 };      // not in any straight line
  const g = P.gaps(rect, room, [blocker, offside]);
  assert.deepEqual(g, { left: 40, right: 10, top: 40, bottom: 40 });
});

test("snapRect pulls an edge onto a wall within tolerance", () => {
  const room = { x: 0, y: 0, w: 100, h: 100 };
  assert.deepEqual(P.snapRect({ x: 2, y: 50, w: 10, h: 10 }, room, 3), { x: 0, y: 50 });
  assert.deepEqual(P.snapRect({ x: 50, y: 88, w: 10, h: 10 }, room, 3), { x: 50, y: 90 });
  assert.deepEqual(P.snapRect({ x: 5, y: 50, w: 10, h: 10 }, room, 3), { x: 5, y: 50 });
});

test("collisions flag overlapping items but not rugs or touching ones", () => {
  const items = [
    { id: "a", x: 0, y: 0, w: 10, d: 10, rot: 0 },
    { id: "b", x: 5, y: 5, w: 10, d: 10, rot: 0 },
    { id: "c", x: 10, y: 3, w: 10, d: 4, rot: 0 },   // touches a, overlaps b
    { id: "rug", x: 0, y: 0, w: 50, d: 50, rot: 0, soft: true },
  ];
  assert.deepEqual([...P.collisions(items)].sort(), ["a", "b", "c"]);
  assert.equal(P.collisions(items.slice(0, 1).concat(items[3])).size, 0);
});

test("current house loads its fixtures on the right floors", () => {
  const items = P.currentItems();
  const toilets = items.filter(i => i.kind === "toilet");
  assert.deepEqual(toilets.map(t => t.floor).sort(), ["f1", "f2"]);
  const tub = items.find(i => i.name === "Tub (bath 1)");
  assert.deepEqual(P.footprint(tub), { x: 0, y: 36, w: 30, h: 60 });
  assert.ok(items.every(i => i.id && P.LEVELS[i.floor]));
});

test("the tub-spot shower fits exactly where the bath 1 tub is", () => {
  const showers = P.CATALOG.find(([sec]) => sec === "Standing showers")[1];
  const s = showers.find(([n]) => n.includes("tub spot"));
  const tub = P.currentItems().find(i => i.name === "Tub (bath 1)");
  assert.deepEqual([s[2], s[3]], [tub.w, tub.d]);
});

test("alternatives group tubs and showers together", () => {
  const names = P.alternatives("tub").map(e => e[0]);
  assert.ok(names.includes("Tub 66×32") && names.includes("Shower 36×36") && names.includes("Clawfoot tub 67×30"));
  assert.ok(!names.includes("Toilet"));
  assert.ok(P.alternatives("toilet").length >= 4);
});

test("swapItem keeps the wall it was against and its rotation", () => {
  const tub = P.currentItems().find(i => i.name === "Tub (bath 1)");   // rot 270, on left wall
  const bath = P.LEVELS.f1.rooms.find(r => r.name === "Bath");
  const n = P.swapItem(tub, ["Tub 66×32", "tub", 66, 32], bath);
  const f = P.footprint(n), of = P.footprint(tub);
  assert.equal(n.rot, 270);
  assert.equal(f.x, bath.x);                                   // still on the left wall
  assert.deepEqual([f.w, f.h], [32, 66]);
  assert.equal(f.y + f.h / 2, of.y + of.h / 2);                 // centered where it was
  assert.equal(P.swapItem({ ...tub, soft: true }, ["Shower 36×36", "shower", 36, 36], bath).soft, undefined);
});

test("interior walls are found between neighbouring rooms", () => {
  const w1 = P.walls(P.LEVELS.f1, "f1");
  assert.deepEqual(w1.map(w => w.label), ["Living Room ↔ Dining Area", "Dining Area ↔ Kitchen", "Kitchen ↔ Bath"]);
  assert.deepEqual([w1[0].w, w1[0].h], [179, 4.5]);
  const w2 = P.walls(P.LEVELS.f2, "f2").map(w => w.label);
  assert.ok(w2.includes("Hall ↔ Bedroom 2") && w2.includes("Bedroom 2 ↔ Bath 2"));
  assert.ok(!w2.some(l => l.includes("Window Alcove")));   // no gap there, not a wall
});

test("effectiveRoom opens up through removed walls only", () => {
  const L = P.LEVELS.f1, lr = L.rooms[0], dn = L.rooms[1], kt = L.rooms[2];
  const chair = { x: 50, y: lr.y + 50, w: 20, h: 20 };
  assert.equal(P.effectiveRoom(L, "f1", [], chair).y, lr.y);
  const [w01, w12] = P.walls(L, "f1");
  const both = P.effectiveRoom(L, "f1", [w01.id, w12.id], chair);
  assert.equal(both.y, kt.y);
  assert.equal(both.y + both.h, lr.y + lr.h);
  assert.equal(both.name, "Living Room + Dining Area + Kitchen");
  // item standing where the wall used to be still finds its space
  assert.ok(P.effectiveRoom(L, "f1", [w01.id], { x: 50, y: lr.y - 10, w: 20, h: 16 }));
  // hall + bedroom 2: only grows sideways where bedroom 2 spans the item
  const L2 = P.LEVELS.f2, hall = L2.rooms.find(r => r.name === "Hall"), bd2 = L2.rooms.find(r => r.name === "Bedroom 2");
  const id = P.walls(L2, "f2").find(w => w.label === "Hall ↔ Bedroom 2").id;
  const nearBed = P.effectiveRoom(L2, "f2", [id], { x: 10, y: bd2.y + 10, w: 20, h: 20 });
  assert.equal(nearBed.x + nearBed.w, bd2.x + bd2.w);
  const nearBath = P.effectiveRoom(L2, "f2", [id], { x: 10, y: hall.y + 10, w: 20, h: 20 });
  assert.equal(nearBath.x + nearBath.w, hall.x + hall.w);
});

test("an added wall splits its room and both sizes recalculate", () => {
  const lr = P.LEVELS.f1.rooms.find(r => r.name === "Living Room");      // 179 x 240
  const L = P.buildLevel("f1", { added: [{ id: "w1", floor: "f1", o: "h", at: lr.y + 120, t: 4.5, px: 50, py: lr.y + 122 }] });
  const rear = L.rooms.find(r => r.name === "Living Room (rear)"), front = L.rooms.find(r => r.name === "Living Room (front)");
  assert.deepEqual([rear.w, rear.h, front.h], [179, 120, 115.5]);
  assert.equal(L.added[0].w, 179);
  // the new wall shows up as an interior wall you could remove again
  assert.ok(P.walls(L, "f1").some(w => w.label === "Living Room (rear) ↔ Living Room (front)"));
  // a wall dragged past the edge stops a foot from it
  const Lc = P.buildLevel("f1", { added: [{ id: "w1", floor: "f1", o: "v", at: 2, t: 4.5, px: 50, py: lr.y + 10 }] });
  assert.equal(Lc.rooms.find(r => r.name === "Living Room (left)").w, 12);
});

test("removing a wall joins the two rooms into one space with its size", () => {
  const base = P.buildLevel("f1");
  const id = P.walls(base, "f1")[0].id;                 // living / dining
  const L = P.buildLevel("f1", { removed: [id] });
  const sp = P.spaces(L).find(s => s.name === "Living Room + Dining Area");
  assert.ok(sp.rect);
  assert.equal(sp.w, 179);
  assert.equal(sp.h, 240 + 4.5 + 157);
  assert.equal(P.spaces(base).length, 4);
});

test("doors can be added in a wall and existing ones taken out", () => {
  const base = P.buildLevel("f1"), w = P.walls(base, "f1")[2];      // kitchen / bath
  const d = P.doorIn(w, w.x + 2, w.y, 32);
  assert.deepEqual([d.x, d.w, d.h], [w.x, 32, w.h]);               // clamped inside the wall
  const L = P.buildLevel("f1", { doors: [{ ...d, id: "d1", floor: "f1" }], removedDoors: [base.doors[0].id] });
  assert.equal(L.doors.length, base.doors.length);
  assert.ok(!L.doors.some(x => x.id === base.doors[0].id) && L.doors.some(x => x.id === "d1"));
});

test("removing a wall takes its doors with it, and putting it back returns them", () => {
  const base = P.buildLevel("f1"), w = P.walls(base, "f1").find(w => base.doors.some(d => d.x >= w.x && d.x + d.w <= w.x + w.w + 0.6 && d.y >= w.y - 0.6 && d.y + d.h <= w.y + w.h + 0.6));
  const inWall = base.doors.filter(d => d.x >= w.x - 0.6 && d.y >= w.y - 0.6 && d.x + d.w <= w.x + w.w + 0.6 && d.y + d.h <= w.y + w.h + 0.6);
  assert.ok(inWall.length > 0);
  const own = { ...P.doorIn(w, w.x + w.w / 2, w.y + w.h / 2, 24), id: "d1", floor: "f1" };
  const L = P.buildLevel("f1", { removed: [w.id], doors: [own] });
  assert.ok(!L.doors.some(d => d.id === "d1" || inWall.some(b => b.id === d.id)));
  assert.equal(L.doors.length, base.doors.length - inWall.length);
  assert.equal(P.buildLevel("f1", { doors: [own] }).doors.length, base.doors.length + 1);
});

test("a door in an added wall moves with the wall and goes when it goes", () => {
  const lr = P.LEVELS.f1.rooms.find(r => r.name === "Living Room");
  const wall = { id: "w1", floor: "f1", o: "h", at: lr.y + 120, t: 4.5, px: 50, py: lr.y + 122 };
  const door = { id: "d1", floor: "f1", wall: "w1", off: 40, dw: 32 };
  const d0 = P.buildLevel("f1", { added: [wall], doors: [door] }).doors.find(d => d.id === "d1");
  assert.deepEqual([d0.x, d0.y, d0.w, d0.h], [40, lr.y + 120, 32, 4.5]);
  const d1 = P.buildLevel("f1", { added: [{ ...wall, at: lr.y + 60, py: lr.y + 62, t: 6 }], doors: [door] }).doors.find(d => d.id === "d1");
  assert.deepEqual([d1.x, d1.y, d1.h], [40, lr.y + 60, 6]);
  assert.ok(!P.buildLevel("f1", { doors: [door] }).doors.some(d => d.id === "d1"));
  // slid past the end, it stops at the end of the wall
  const d2 = P.buildLevel("f1", { added: [wall], doors: [{ ...door, off: 500 }] }).doors.find(d => d.id === "d1");
  assert.equal(d2.x + d2.w, 179);
});

test("a removed wall stays removed when the room next to it is split", () => {
  const id = P.walls(P.buildLevel("f1"), "f1")[0].id;                 // living / dining
  const lr = P.LEVELS.f1.rooms[0];
  const L = P.buildLevel("f1", { removed: [id], added: [{ id: "w", floor: "f1", o: "v", at: 90, t: 4.5, px: 92, py: lr.y + 50 }] });
  const pieces = P.walls(L, "f1").filter(w => P.isRemoved("f1", L.removed, w));
  assert.equal(pieces.length, 2);                                       // both halves still open
});

test("a room too small for a wall is left alone", () => {
  const alc = P.LEVELS.f2.rooms.find(r => r.name === "Window Alcove");  // 12" deep
  const L = P.buildLevel("f2", { added: [{ id: "w", floor: "f2", o: "h", at: alc.y + 4, t: 4.5, px: alc.x + 9, py: alc.y + 6 }] });
  assert.equal(L.added.length, 0);
  assert.equal(L.rooms.length, P.LEVELS.f2.rooms.length);
});

test("problems: outside the rooms, blocking a window, overlapping", () => {
  const L = P.buildLevel("f1"), lr = P.LEVELS.f1.rooms[0];
  const it = (id, x, y, w, d, extra = {}) => ({ id, name: id, kind: "box", x, y, w, d, rot: 0, ...extra });
  // living room right-wall window: plan y 534-584.4, sill 30"
  const out = P.problems(L, [
    it("ok", 60, lr.y + 60, 30, 30),
    it("poke", -5, lr.y + 60, 30, 30),
    it("tall", 159, 540, 20, 30, { ht: 80 }),
    it("low", 159, 540, 20, 30, { id: "low", ht: 20 }),
    it("a", 60, lr.y + 150, 30, 30), it("b", 70, lr.y + 160, 30, 30),
    it("rug", -20, lr.y, 300, 300, { soft: true }),
    { ...it("rad", 159, 540, 20, 9), kind: "radiator" },
  ]);
  assert.ok(!out.has("ok") && !out.has("rug"));
  assert.match(out.get("poke")[0], /sticks out/);
  assert.match(out.get("tall").join(), /blocks a window/);
  assert.ok(!(out.get("low") || []).some(r => /window/.test(r)));   // below the sill
  assert.ok(!(out.get("rad") || []).some(r => /window/.test(r)));   // radiators live under windows
  assert.match(out.get("a")[0], /overlaps/);
});

test("the house as it is today has nothing flagged (the kitchen window starts just past the pantry tower)", () => {
  const flagged = ["b", "f1", "f2"].flatMap(f =>
    [...P.problems(P.buildLevel(f), P.currentItems().filter(i => i.floor === f)).entries()]);
  assert.deepEqual(flagged, []);
});

test("spaces give a label width: the room itself, or the biggest room of an L-shaped space", () => {
  const split = P.buildLevel("f2", { added: [{ id: "a", floor: "f2", o: "v", t: 4.5, at: 100, px: 102, py: 160 }] });
  const left = P.spaces(split).find(sp => sp.name === "Rear Bedroom (left)");
  assert.equal(left.lw, 65);
  const L = P.buildLevel("f2", { removed: ["f2:0,402,70,4.5"] });   // Hall + Primary Bedroom: an L
  const joined = P.spaces(L).find(sp => /Hall/.test(sp.name));
  assert.ok(!joined.rect);
  assert.equal(joined.lw, 179);
});

const E = require("../planner-electrical.js");

test("lights and outlets come over from the electrical plan in plan inches", () => {
  const pts = P.electricalToday(E);
  assert.equal(pts.filter(p => p.layer === "outlet").length, 33);
  assert.equal(pts.filter(p => p.layer === "light").length, 33);
  const o1 = pts.find(p => p.id === "e-o1");   // 2.94 ft across, 19.54 ft from the front
  assert.deepEqual([o1.floor, o1.x, o1.y], ["f1", 35.3, 389.5]);
  assert.equal(P.roomAt(P.LEVELS.f1, o1.x, o1.y).name, "Living Room");
  assert.equal(pts.find(p => p.id === "e-o17").f, "outdoor");
  assert.equal(pts.find(p => p.id === "e-o13").f, "gfci");
});

test("the house today has a light in every room and no outlet hidden by furniture", () => {
  const pts = P.electricalToday(E), items = P.currentItems();
  for (const f of ["b", "f1", "f2"]) {
    const fp = pts.filter(p => p.floor === f);
    assert.deepEqual(P.darkRooms(P.buildLevel(f), fp), [], f);
    assert.equal(P.elecProblems(fp, items.filter(i => i.floor === f)).size, 0, f);
  }
});

test("splitting a room leaves the new half without a light", () => {
  const pts = P.electricalToday(E).filter(p => p.floor === "f2");
  const L = P.buildLevel("f2", { added: [{ id: "a", floor: "f2", o: "v", t: 4.5, at: 100, px: 102.25, py: 160 }] });
  assert.deepEqual(P.darkRooms(L, pts), ["Rear Bedroom (left)"]);
});

test("a tall item in front of a low outlet hides it; a fridge or a counter outlet doesn't count", () => {
  const out = { id: "o", layer: "outlet", floor: "f1", x: 3, y: 300, h: "Low" };
  const sofa = { id: "s", name: "Sofa", kind: "sofa", floor: "f1", x: 0, y: 280, w: 84, d: 36, rot: 90 };
  assert.deepEqual([...P.elecProblems([out], [sofa])], [["o", ["hidden behind the Sofa"]]]);
  assert.equal(P.elecProblems([out], [{ ...sofa, kind: "fridge" }]).size, 0);
  // a TV console or nightstand uses the outlet behind it
  assert.equal(P.elecProblems([out], [{ ...sofa, name: "TV console", kind: "box" }]).size, 0);
  assert.equal(P.elecProblems([out], [{ ...sofa, name: "Nightstand", kind: "box" }]).size, 0);
  assert.equal(P.elecProblems([{ ...out, h: "Counter (about 44 in)" }], [sofa]).size, 0);
  assert.equal(P.mountHeight("About 6 ft 6 in"), 78);
  assert.equal(P.mountHeight("Behind fridge"), null);
});

test("3D wall blocks respect moved openings, added partitions and removed walls", () => {
  const lr = P.LEVELS.f1.rooms[0];
  const wall = { id: "w1", floor: "f1", o: "h", at: lr.y + 120, t: 4.5, px: 50, py: lr.y + 122 };
  const door = { id: "d1", floor: "f1", wall: "w1", off: 20, dw: 30 };
  const blocked = (L, x, y) => P.wallBlocks(L).some(r => x > r.x && x < r.x+r.w && y > r.y && y < r.y+r.h);
  const L = P.buildLevel("f1", { added: [wall], doors: [door] });
  assert.ok(blocked(L, 80, wall.at+1));
  assert.ok(!blocked(L, 35, wall.at+1));
  assert.ok(blocked(P.buildLevel("f1", {added:[wall], doors:[{...door, off:65}]}), 35, wall.at+1));
  const kitchen = P.walls(L,"f1").find(w => w.label === "Dining Area ↔ Kitchen");
  assert.ok(blocked(L, 140, kitchen.y+1));
  assert.ok(!blocked(P.buildLevel("f1", {removed:[kitchen.id]}), 140, kitchen.y+1));
});

test("half inch dimensions round trip and a replacement gets its own height", () => {
  for (const n of [.5, 12.5, 34.5, 75.5]) assert.equal(P.parseLen(P.fmtLen(n)), n);
  const bed = {name:"Bed",kind:"bed",w:60,d:80,rot:90,x:30,y:30,ht:42};
  const next = P.swapItem(bed, ["Full bed","bed",54,75], {x:0,y:0,w:180,h:150});
  assert.equal(P.height(next),25);
  assert.equal(P.footprint(next).w,75);
});

test("the nightstand touches the bed but the dresser still has a 7 inch gap", () => {
  const bed = {x:94,y:0,w:60,h:80};
  assert.equal(P.sideGap(bed, {x:154,y:0,w:20,h:16}), 0);
  assert.equal(P.sideGap(bed, {x:161,y:40,w:18,h:60}), 7);
  assert.equal(P.sideGap(bed, {x:161,y:90,w:18,h:60}), Infinity);
});

test("only indoor ceiling fixtures generate light sources", () => {
  const p = {layer:"light", f:"ceiling", k:"have"};
  assert.equal(P.ceilingType(p), "flush");
  for (const patch of [{out:true},{layer:"outlet"},{f:"switch"},{k:"newswitch"},{f:"strip"},{f:"sconce"},{f:"constructor"}]) {
    assert.equal(P.ceilingType({...p,...patch}),null);
  }
  for (const f of Object.keys(P.ceilingFixtures)) assert.equal(P.ceilingType({...p,f}),f);
});

test("a recessed beam is narrower and sharper than a flush mount, with a higher source than a pendant", () => {
  const {recessed,flush,pendant} = P.ceilingFixtures;
  assert.ok(recessed.angle < flush.angle);
  assert.ok(recessed.softness < flush.softness);
  assert.ok(recessed.drop < pendant.drop);
});

test("bath flooring follows each side when a divider moves and falls back when removed", () => {
  const split = at => P.buildLevel("f1", {added:[{id:"divider",floor:"f1",o:"v",at,t:4.5,px:at+2,py:60}]});
  const finishes = {"f1:Bath":"sage"};
  const at = (level,x) => P.floorFinish("f1",P.roomAt(level,x,60),finishes);
  const bath = split(57.5);
  assert.equal(at(bath,20),"sage");
  assert.equal(at(bath,80),"sage");
  finishes["f1:@divider:right"]="ivory";
  assert.equal(at(bath,50),"sage");
  assert.equal(at(bath,80),"ivory");
  assert.equal(at(split(40),50),"ivory");
  assert.equal(at(P.buildLevel("f1"),80),"sage");
});

test("a second partition inherits only the side it divides", () => {
  const level = P.buildLevel("f1",{added:[
    {id:"a",floor:"f1",o:"v",at:57.5,t:4.5,px:59,py:60},
    {id:"b",floor:"f1",o:"h",at:52,t:4.5,px:25,py:54},
  ]});
  const finishes = {"f1:@a:left":"sage","f1:@b:rear":"clay"};
  const at = (x,y) => P.floorFinish("f1",P.roomAt(level,x,y),finishes);
  assert.equal(at(25,30),"clay");
  assert.equal(at(25,80),"sage");
  assert.equal(at(80,30),"tile");
});

test("TV screens fit their stands and count toward window obstruction in saved and new plans", () => {
  const floor = P.buildLevel("f1");
  const stand = { id: "v", name: "TV console", kind: "box", x: 163, y: 390, w: 60, d: 16, rot: 90, ht: 22 };
  for (const it of [stand, { ...stand, kind: "tv", name: "Media" }]) {
    assert.equal(P.screenWidth(it), 48);
    assert.match(P.problems(floor, [it]).get("v")[0], /blocks a window/);
  }
  assert.equal(P.problems(floor, [{ ...stand, name: "Sideboard" }]).size, 0);
  assert.equal(P.screenWidth({ w: 40 }), 36);
});
