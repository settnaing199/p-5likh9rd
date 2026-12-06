/* What differs between two files, floor by floor: for agents (planner.compare)
 * and anyone weighing two options. */
import { FLOORS, level, P, type Floor, type Layout, type Rect } from "./core"

type FloorDiff = { floor: Floor; onlyA: string[]; onlyB: string[]; moved: string[]; walls: string[]; issuesA: number; issuesB: number; elec: string[] }

function countNames(items: { name: string }[]) {
  const m = new Map<string, number>()
  for (const i of items) m.set(i.name, (m.get(i.name) || 0) + 1)
  return m
}
function minus(a: Map<string, number>, b: Map<string, number>) {
  const out: string[] = []
  for (const [k, n] of a) { const d = n - (b.get(k) || 0); if (d > 0) out.push(d > 1 ? `${k} ×${d}` : k) }
  return out
}
export function diff(A: Layout, B: Layout): FloorDiff[] {
  return FLOORS.map(({ key: floor }) => {
    const ia = A.items.filter(i => i.floor === floor), ib = B.items.filter(i => i.floor === floor)
    const byId = new Map(ib.map(i => [i.id, i]))
    const moved = ia.filter(i => { const o = byId.get(i.id); return o && (o.x !== i.x || o.y !== i.y || o.rot !== i.rot || o.w !== i.w || o.d !== i.d) }).map(i => i.name)
    const LA = level(floor, A.walls), LB = level(floor, B.walls)
    const ws = P.walls(P.LEVELS[floor], floor) as (Rect & { label: string })[]
    const walls: string[] = []
    for (const w of ws) {
      const ra = P.isRemoved(floor, A.walls.removed, w), rb = P.isRemoved(floor, B.walls.removed, w)
      if (ra !== rb) walls.push(`${w.label}: ${ra ? "open" : "wall"} → ${rb ? "open" : "wall"}`)
    }
    const aa = A.walls.added.filter(w => w.floor === floor).length, ab = B.walls.added.filter(w => w.floor === floor).length
    if (aa !== ab) walls.push(`New walls: ${aa} → ${ab}`)
    const da = LA.doors.length, db = LB.doors.length
    if (da !== db) walls.push(`Doors: ${da} → ${db}`)
    const pa = A.elec.filter(p => p.floor === floor), pb = B.elec.filter(p => p.floor === floor)
    const elec = [...minus(countNames(pb), countNames(pa)).map(n => `+ ${n}`), ...minus(countNames(pa), countNames(pb)).map(n => `− ${n}`)]
    return {
      floor, onlyA: minus(countNames(ia), countNames(ib)), onlyB: minus(countNames(ib), countNames(ia)), moved, walls, elec,
      issuesA: (P.problems(LA, ia) as Map<string, unknown>).size, issuesB: (P.problems(LB, ib) as Map<string, unknown>).size,
    }
  })
}
