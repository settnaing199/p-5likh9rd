import { useEffect, useMemo, useRef, useState } from "react"
import { FLOORS, level, P, type Floor, type Rect, type Walls } from "./core"

type Location = { floor: Floor; x: number; y: number }
type Space = Rect & { name: string; cx: number; cy: number; sqft: number }

export const floorName = (f: Floor) => FLOORS.find(v => v.key === f)!.name
export const floors: Floor[] = ["b", "f1", "f2"]
const initialAngle = 74

/* The labelled room a spot is in (or nearest to); outdoor devices are "Outside".
 * Joined rooms aren't rectangles, so match against the plan's own rooms first. */
type Named = Rect & { name: string }
const gapTo = (r: Rect, x: number, y: number) => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h))
const nearest = <T extends Rect>(list: T[], x: number, y: number) =>
  list.reduce<T | null>((a, r) => !a || gapTo(r, x, y) < gapTo(a, x, y) ? r : a, null)
export function roomName(lv: { rooms: Named[]; spaces: Space[] }, x: number, y: number, out?: boolean) {
  if (out) return "Outside"
  const r = nearest(lv.rooms, x, y)
  return lv.spaces.find(s => r && s.name.split(" + ").includes(r.name))?.name ?? nearest(lv.spaces, x, y)?.name ?? ""
}


export function useHouseMap(walls: Walls) {
  const [focus, focusFloor] = useState<Floor | "">("")
  const [spread, explode] = useState(true)
  const [angle, rotate] = useState(initialAngle)
  const [moving, animate] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches)
  const [box, setBox] = useState({ w: 800, h: 600 })
  const svg = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const el = svg.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width || 1, h: e.contentRect.height || 1 }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const levels = useMemo(() => floors.map(f => {
    const L = level(f, walls)
    const spaces = (P.spaces(L) as (Space & { label: boolean })[]).filter(s => s.label && s.sqft >= 12)
    return { f, rooms: L.rooms as Named[], walls: P.wallBlocks(L) as Rect[], spaces }
  }), [walls])
  const lv = (f: Floor) => levels[floors.indexOf(f)]
  // Zoomed floors are drawn flat from above, long side along the screen's long side.
  function zoomTo(f: Floor | "") {
    focusFloor(f)
    rotate(f ? (box.w > box.h * 1.1 ? 90 : 0) : initialAngle)
  }
  // Orthographic cutaway. All floors use the same house coordinates in inches.
  const pitch = focus ? 1 : .32, lift = focus ? 0 : 1, yaw = angle * Math.PI / 180, gap = focus ? 0 : spread ? 219 : 110
  const S = Math.sin(yaw), C = Math.cos(yaw)
  const base = (f: Floor) => floors.indexOf(f) * gap
  const project = (x: number, z: number, h: number) =>
    [(z - 320) * S + (x - 90) * C, ((z - 320) * C - (x - 90) * S) * pitch - h * lift]
  const pos = (p: Location, h: number) => project(p.x, p.y, base(p.floor) + h)
  const extent = 330 * Math.abs(C) + 105 * Math.abs(S)
  const margin = extent * pitch + 30
  const top = 2 * gap + margin + (focus ? 40 : 125)
  const half = 330 * Math.abs(S) + 105 * Math.abs(C) + (focus ? 20 : 50)
  const remote = !!focus && focus !== "b"
  const width = 2 * half + (remote ? 120 : 0)
  // viewBox units per screen pixel, so dots and labels keep a usable size on any screen
  const k = Math.max(width / box.w, (top + margin) / box.h)
  const dot = 6 * k, hit = Math.max(16, 20 * k), pinScale = Math.min(2, Math.max(.8, k * .85))
  const polygon = (r: Rect, h: number) => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(([x, z]) => project(x, z, h))
  const shown = levels.filter(l => !focus || l.f === focus)

  return { focus, zoomTo, levels, lv, moving, k, hit, dot, pinScale, pos, project, base, remote, half,
    spread, explode, animate, svg, top, width, margin, angle, rotate, shown, polygon, C, S }
}
