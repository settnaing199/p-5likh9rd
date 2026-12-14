import { useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@ui-sdk/react/button"
import { toast } from "@ui-sdk/react/toast"
import { fitText, FLOORS, houseToday, kindName, level, P, type Floor, type Layout, type Point, type Rect } from "./core"
import "./electrical.css"

const survey = houseToday()
const panel = { floor: "b", x: 55, y: 510 } as const
// Decided 2026-12-13: the electrician recommended a full rewire with a new 200 A service.
const SERVICE = {
  existing: { amps: "100 A", line: "Basement · Sylvania · 100 A disconnect" },
  proposed: { amps: "200 A", line: "Basement · new 200 A panel · full rewire" },
}
type Location = { floor: Floor; x: number; y: number }
type Fix = "rewire" | "scope"
type Finding = {
  title: string; area: string; pages: string; note: string; fix: Fix; after: string
  pin?: Location; attic?: boolean; h?: number; dx?: number
}
type Space = Rect & { name: string; cx: number; cy: number; sqft: number }

// The document's printed numbers are one behind the PDF viewer.
const findings: Finding[] = [
  { title: "Improper wire terminations", area: "Basement panel", pages: "25", pin: panel, h: 54, dx: 28, fix: "rewire",
    note: "The inspector found improperly terminated wires. Have a licensed electrician assess the panel promptly. The marker is approximate, beside the meter.",
    after: "The new panel replaces these terminations." },
  { title: "Overheated outlet", area: "Kitchen", pages: "43", pin: { floor: "f1", x: 90, y: 160 }, fix: "rewire",
    note: "Scorching was reported on one receptacle. Avoid using it pending professional evaluation. The report also found no kitchen GFCI protection. This pin marks the room only.",
    after: "Every receptacle is replaced, and the kitchen counters get GFCI protection." },
  { title: "Questionable attic wiring", area: "Attic", pages: "39", attic: true, h: 151, pin: { floor: "f2", x: 90, y: 320 }, fix: "rewire",
    note: "The inspector flagged a potential shock or fire hazard and could not tell whether the wiring was live. Keep clear pending professional evaluation. Exact location unknown.",
    after: "The attic is rewired. Ask the electrician to confirm the old runs are disconnected." },
  { title: "Ungrounded branches", area: "House-wide", pages: "25, 31", fix: "rewire",
    note: "Most branch wiring was reported ungrounded. The inspector noted two-prong outlets and both cloth and plastic insulation in BX cable. Individual circuits were not traced.",
    after: "New grounded cable runs to every outlet." },
  { title: "Service grounding and rating", area: "Service", pages: "26", fix: "rewire",
    note: "Only the water pipe was identified as a grounding electrode. The inspector could not confirm the service conductor rating. Ask the electrician to verify both.",
    after: "The new 200 A service comes with a proper grounding system and a known rating." },
  { title: "Missing GFCI protection", area: "Downstairs bath", pages: "65–66", pin: { floor: "f1", x: 31, y: 60 }, fix: "scope",
    note: "Outlets lacked GFCI protection. The exact outlet location is unclear. The report also notes missing mechanical exhaust.",
    after: "The rewire adds GFCI. Add an exhaust fan, vented outside, to the scope." },
  { title: "Missing GFCI protection", area: "Upstairs bath", pages: "60", pin: { floor: "f2", x: 125, y: 253 }, fix: "scope",
    note: "Outlets lacked GFCI protection. No exhaust fan was installed. Marker indicates the bathroom.",
    after: "The rewire adds GFCI. Add an exhaust fan, vented outside, to the scope." },
  { title: "Inoperable fan", area: "Living room", pages: "28", pin: { floor: "f1", x: 89.5, y: 480 }, fix: "scope",
    note: "The original ceiling fan did not operate during inspection. The cause was not established.",
    after: "The rewire replaces its wiring. Decide whether to keep or replace the fan." },
  { title: "Unknown switch", area: "Bedroom 2", pages: "32", pin: { floor: "f2", x: 78, y: 322 }, fix: "rewire",
    note: "The inspector could not identify what this switch controls. Its load is unverified.",
    after: "Every switch is rewired, so this one gets a known purpose." },
]
const FIX_LABEL: Record<Fix, string> = { rewire: "Fixed by the rewire", scope: "Needs added scope" }
const fixedCount = findings.filter(f => f.fix === "rewire").length

const colors = { Lighting: "#ffdb70", Outlets: "#69c0ff", Kitchen: "#ffa357", Bathrooms: "#59dfac", Appliances: "#ff8588", Mechanical: "#c9a3ff" }
type Group = keyof typeof colors
function group(p: Point): Group {
  if (p.f === "exhaust" || /boiler|HVAC|air conditioner|AC window/i.test(p.name)) return "Mechanical"
  if (p.layer === "light") return "Lighting"
  if (p.f === "amp20" || /fridge|range|laundry|dishwasher|dryer|washer/i.test(p.name)) return "Appliances"
  if (/bath/i.test(p.name)) return "Bathrooms"
  if (/kitchen/i.test(p.name)) return "Kitchen"
  return "Outlets"
}
const floorName = (f: Floor) => FLOORS.find(v => v.key === f)!.name
const floors: Floor[] = ["b", "f1", "f2"]
const proposed = (p: Point) => p.k === "add" || p.k === "newswitch"
const isSwitch = (p: Point) => p.k === "switch" || p.k === "newswitch" || p.f === "switch"
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : word.endsWith("h") ? "es" : "s"}`
const initialAngle = 74

/* The labelled room a spot is in (or nearest to); outdoor devices are "Outside".
 * Joined rooms aren't rectangles, so match against the plan's own rooms first. */
type Named = Rect & { name: string }
const gapTo = (r: Rect, x: number, y: number) => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h))
const nearest = <T extends Rect>(list: T[], x: number, y: number) =>
  list.reduce<T | null>((a, r) => !a || gapTo(r, x, y) < gapTo(a, x, y) ? r : a, null)
function roomName(lv: { rooms: Named[]; spaces: Space[] }, x: number, y: number, out?: boolean) {
  if (out) return "Outside"
  const r = nearest(lv.rooms, x, y)
  return lv.spaces.find(s => r && s.name.split(" + ").includes(r.name))?.name ?? nearest(lv.spaces, x, y)?.name ?? ""
}

type Row = {
  key: string; floor: Floor; name: string; lights: number; switches: number; outlets: number
  fix: number; check: number; add: number; gfci: number; findings: number[]
}
function describe(r: Row) {
  return [r.lights && plural(r.lights, "light"), r.switches && plural(r.switches, "switch"), r.outlets && plural(r.outlets, "outlet")]
    .filter(Boolean).join(" · ") || "No devices"
}
function flags(r: Row, plan: boolean) {
  return [r.fix && `${r.fix} to fix`, r.check && `${r.check} to check`, r.gfci && `${r.gfci} ${r.gfci === 1 ? "needs" : "need"} GFCI`, plan && r.add && `${r.add} new`]
    .filter(Boolean) as string[]
}

export default function Electrical({ layout, onEdit }: { layout: Layout; onEdit?: (p: Point) => void }) {
  const [plan, setPlan] = useState(false)
  const [filter, setFilter] = useState<Group | "">("")
  const [room, setRoom] = useState("")
  const [selected, select] = useState("")
  const [issue, inspect] = useState<number | null>(null)
  const [focus, focusFloor] = useState<Floor | "">("")
  const [spread, explode] = useState(true)
  const [angle, rotate] = useState(initialAngle)
  const [moving, animate] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches)
  const [box, setBox] = useState({ w: 800, h: 600 })
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ x: number; angle: number } | null>(null)
  useEffect(() => {
    const el = svg.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width || 1, h: e.contentRect.height || 1 }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const source = plan ? layout : survey
  const service = plan ? SERVICE.proposed : SERVICE.existing
  const levels = useMemo(() => floors.map(f => {
    const L = level(f, source.walls)
    const spaces = (P.spaces(L) as (Space & { label: boolean })[]).filter(s => s.label && s.sqft >= 12)
    return { f, rooms: L.rooms as Named[], walls: P.wallBlocks(L) as Rect[], spaces }
  }), [source.walls])
  const lv = (f: Floor) => levels[floors.indexOf(f)]
  const all = source.elec.filter(p => plan || !proposed(p))
  const roomKey = (p: Point) => p.floor + ":" + roomName(lv(p.floor), p.x, p.y, p.out)

  const rows = (() => {
    const map = new Map<string, Row>()
    const row = (floor: Floor, name: string) => {
      const key = floor + ":" + name
      if (!map.has(key)) map.set(key, { key, floor, name, lights: 0, switches: 0, outlets: 0, fix: 0, check: 0, add: 0, gfci: 0, findings: [] })
      return map.get(key)!
    }
    for (const L of levels) for (const s of L.spaces) row(L.f, s.name)
    for (const p of all) {
      const r = row(p.floor, roomName(lv(p.floor), p.x, p.y, p.out))
      if (isSwitch(p)) r.switches++
      else if (p.layer === "light") r.lights++
      else r.outlets++
      if (p.k === "fix" || p.k === "replace") r.fix++
      if (p.k === "verify") r.check++
      if (proposed(p)) r.add++
      if (p.layer === "outlet" && !p.out && p.f !== "gfci" && /bath|kitchen/i.test(r.name)) r.gfci++
    }
    findings.forEach((v, i) => { if (v.pin && !v.attic) row(v.pin.floor, roomName(lv(v.pin.floor), v.pin.x, v.pin.y)).findings.push(i) })
    return [...map.values()].filter(r => r.lights + r.switches + r.outlets + r.findings.length)
  })()

  const points = all.filter(p => (!focus || focus === p.floor) && (!filter || group(p) === filter) && (!room || roomKey(p) === room))
  const active = points.find(p => p.id === selected)
  const finding = issue === null ? null : findings[issue]
  const editable = active && onEdit && layout.elec.some(p => p.id === active.id)
  const roomRow = rows.find(r => r.key === room)

  function reveal(id: string) {
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "nearest" }))
  }
  // Zoomed floors are drawn flat from above, long side along the screen's long side.
  function zoomTo(f: Floor | "") {
    focusFloor(f)
    rotate(f ? (box.w > box.h * 1.1 ? 90 : 0) : initialAngle)
  }
  function showIssue(i: number) {
    inspect(i)
    reveal("finding-" + i)
    select("")
    setFilter("")
    setRoom("")
    if (focus) zoomTo(findings[i].pin?.floor ?? "")
  }
  function trace(id: string) { select(id); inspect(null) }
  function showGroup(value: Group | "") { setFilter(value); trace("") }
  function showRoom(r: Row) {
    if (room === r.key) { setRoom(""); return }
    setRoom(r.key)
    setFilter("")
    trace("")
    if (focus !== r.floor) zoomTo(r.floor)
    reveal("map")
  }
  function reset() { zoomTo(""); explode(true); setRoom(""); showGroup("") }
  async function copySummary() {
    const lines = [`Electrical, room by room (${plan ? "proposed layout" : "house today"})`, `Service: ${service.line}`, ""]
    for (const f of floors) {
      const list = rows.filter(r => r.floor === f)
      if (!list.length) continue
      lines.push(floorName(f))
      for (const r of list) {
        const extra = flags(r, plan)
        lines.push(`- ${r.name}: ${describe(r)}${extra.length ? ` (${extra.join(", ")})` : ""}`)
      }
      lines.push("")
    }
    lines.push("Inspection findings, July 2026")
    findings.forEach((v, i) => lines.push(`${i + 1}. ${v.title}, ${v.area} (p. ${v.pages}): ${FIX_LABEL[v.fix].toLowerCase()}. ${v.after}`))
    try {
      await navigator.clipboard.writeText(lines.join("\n"))
      toast("Copied the room-by-room list. Paste it into an email or a bid request.")
    } catch {
      toast("Couldn't copy. Your browser blocked the clipboard.")
    }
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
  const remotePanel = !!focus && focus !== "b"
  const width = 2 * half + (remotePanel ? 120 : 0)
  // viewBox units per screen pixel, so dots and labels keep a usable size on any screen
  const k = Math.max(width / box.w, (top + margin) / box.h)
  const dot = 6 * k, hit = Math.max(16, 20 * k), pinScale = Math.min(2, Math.max(.8, k * .85))
  const start = remotePanel ? [half + 60, 0] : pos(panel, 54)
  const polygon = (r: Rect, h: number) => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(([x, z]) => project(x, z, h))
  const height = (p: Point) => P.ceilingType(p) ? 92 : P.mountHeight(p.h) ?? (p.layer === "light" ? 48 : 18)

  // Fan out dots that would land on top of each other.
  const at = new Map<string, number[]>()
  const clusters: { x: number; y: number; items: Point[] }[] = []
  for (const p of points) {
    const [x, y] = pos(p, height(p))
    const c = clusters.find(c => Math.hypot(c.x - x, c.y - y) < dot * 2.3)
    if (c) c.items.push(p)
    else clusters.push({ x, y, items: [p] })
  }
  for (const c of clusters) {
    const n = c.items.length
    const ring = n === 1 ? 0 : Math.max(dot * 1.7, n * dot * 2.5 / (2 * Math.PI))
    c.items.forEach((p, i) => {
      const a = -Math.PI / 2 + i * 2 * Math.PI / n
      at.set(p.id, [c.x + ring * Math.cos(a), c.y + ring * Math.sin(a)])
    })
  }

  function route(p: Point) {
    // Space the six color bands apart where they share a schematic trunk.
    const band = Object.keys(colors).indexOf(group(p))
    const h = base(p.floor) + (p.floor === "b" ? 72 : 5) + band * 4
    const x = panel.x + band * 7, z = panel.y + (band - 2.5) * 5
    return [start, project(x, z, remotePanel ? h : 54), project(x, z, h), project(x, p.y, h), project(p.x, p.y, h), at.get(p.id)!]
      .map(v => v.join(",")).join(" ")
  }
  const shown = levels.filter(l => !focus || l.f === focus)
  const visibleFindings = findings.map((v, i) => ({ v, i })).filter(({ v }) =>
    v.pin && (!focus || v.pin.floor === focus) && !active && !filter &&
    (!room || (!v.attic && v.pin.floor + ":" + roomName(lv(v.pin.floor), v.pin.x, v.pin.y) === room)))

  return <section className="wiring" aria-label="Electrical explorer">
    <div className="wire-map" id="map">
      <div className="wire-toolbar">
        <select aria-label="Zoom to floor" value={focus} onChange={e => { zoomTo(e.target.value as Floor | ""); setRoom(""); showGroup("") }}>
          <option value="">All floors</option>
          {FLOORS.map(f => <option key={f.key} value={f.key}>{f.name}</option>)}
        </select>
        {!focus && <Button aria-pressed={spread} onClick={() => explode(!spread)}>{spread ? "Stack floors" : "Separate floors"}</Button>}
        <Button aria-pressed={moving} onClick={() => animate(!moving)}>{moving ? "Pause flow" : "Play flow"}</Button>
        <Button onClick={reset}>Reset view</Button>
      </div>
      <svg ref={svg} viewBox={[-half, -top, width, top + margin].join(" ")} tabIndex={0}
        aria-label="House floors with lights and outlets. Drag sideways or use the arrow keys to rotate."
        onKeyDown={e => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); rotate(angle + (e.key === "ArrowLeft" ? -15 : 15)) } }}
        onPointerDown={e => { drag.current = { x: e.clientX, angle } }}
        onPointerMove={e => {
          const d = drag.current
          if (!d || !e.buttons) return
          const dx = e.clientX - d.x
          if (Math.abs(dx) > 4) { e.currentTarget.setPointerCapture(e.pointerId); rotate(d.angle + dx * .5) }
        }}
        onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
        {shown.map(({ f, rooms, walls }) => <g key={f}>
          {rooms.map((r, i) => <polygon key={i} points={polygon(r, base(f)).join(" ")} fill="#204456" fillOpacity=".56" stroke="#578295" strokeWidth={focus ? k : 1} />)}
          {walls.map((r, i) => {
            const low = polygon(r, base(f))
            if (focus) return <polygon key={i} points={low.join(" ")} fill="#92baca" fillOpacity=".75" />
            const high = polygon(r, base(f) + 96)
            return <g key={i} stroke="#92baca" strokeWidth=".85" fill="#72b5d1" fillOpacity=".055">
              <polygon points={high.join(" ")} />
              {[0, 1].map(j => <polygon key={j} points={[low[j], low[j + 1], high[j + 1], high[j]].join(" ")} strokeOpacity=".45" />)}
            </g>
          })}
          {!focus && <text x={-half + 14} y={-base(f) - 139} fill="#c4dee9" fontSize={Math.max(21, 13 * k)} fontWeight="600">{floorName(f)}</text>}
        </g>)}
        {points.map(p => <polyline key={p.id} points={route(p)} fill="none" stroke={colors[group(p)]} strokeWidth={(active === p ? 3 : 1.6) * Math.max(1, k * .8)}
          strokeDasharray="7 6" opacity={active ? active === p ? 1 : .015 : filter || room ? .85 : .31}
          className={moving && (!active || active === p) ? "wire-flow" : undefined} />)}
        {shown.map(({ f, spaces }) => <g key={f}>
          {spaces.map(s => {
            const [x, y] = project(s.cx, s.cy, base(f))
            const on = room === f + ":" + s.name
            // shrink a name to its room's on-screen width, then shorten it if it still won't fit
            const roomWidth = (Math.abs(s.w * C) + Math.abs(s.h * S)) * .9
            const want = (focus ? 13 : 9.5) * Math.max(1, k)
            const size = Math.max(want * .65, Math.min(want, roomWidth / (s.name.length * .56)))
            const name = fitText(s.name, roomWidth, size)
            return name && <text key={s.name + s.x + s.y} x={x} y={y} className="wire-room" textAnchor="middle" dominantBaseline="middle"
              fontSize={size} fill={on ? "#fff" : "#a9cddc"} fontWeight={on ? 700 : 500}
              opacity={room && !on ? .45 : 1}><title>{s.name}</title>{name}</text>
          })}
        </g>)}
        {points.map(p => {
          const on = active === p, c = colors[group(p)]
          return <g key={p.id} transform={`translate(${at.get(p.id)})`} className="wire-pin"
            opacity={active && !on ? .38 : 1} onClick={() => trace(p.id)}>
            <title>{p.name}</title>
            <circle r={hit} fill="transparent" />
            <circle r={on ? dot * 1.7 : dot} fill={p.k === "verify" ? "#122231" : c} stroke={on ? "white" : c} strokeWidth={k * 1.6} />
            {proposed(p) && <circle r={dot * 1.75} fill="none" stroke={c} strokeWidth={k * 1.2} />}
          </g>
        })}
        <g transform={`translate(${start}) scale(${pinScale})`} className="wire-pin" onClick={() => showIssue(0)}>
          <title>{service.line}</title>
          <rect x="-18" y="-23" width="36" height="46" rx="4" fill="#14212b" stroke="#fff" strokeWidth="2" />
          {[-12, 0, 12].map(y => <path key={y} d={`M-11 ${y}h8m6 0h8`} stroke="#c6e1eb" strokeWidth="5" />)}
          <text y="44" textAnchor="middle" fill="#fff" fontSize="18" fontWeight="600">{service.amps}</text>
        </g>
        {visibleFindings.map(({ v, i }) => {
          const [x, y] = pos(v.pin!, v.h ?? 56)
          return <g key={i} transform={`translate(${x + (v.dx ?? (focus && v.attic ? 40 : 0)) * pinScale} ${y - 23 * pinScale}) scale(${pinScale})`} className="wire-pin" onClick={() => showIssue(i)}>
            <title>{v.title}</title>
            <path d="M0 10v15" stroke="#ff8f72" strokeWidth="2" />
            <circle r="17" fill={issue === i ? "#fff" : "#ad3c2f"} stroke="#ff9377" strokeWidth="2" />
            <text y="6" textAnchor="middle" fontSize="18" fontWeight="700" fill={issue === i ? "#922c24" : "white"}>{i + 1}</text>
            {v.attic && <text x="21" y="5" fontSize="18" fill="#ffbaa5">Attic</text>}
          </g>
        })}
      </svg>
      <div className="wire-caption" aria-live="polite">
        {active ? <div className="wire-card">
          <strong>{active.name}</strong>
          <p>{floorName(active.floor)} · {roomName(lv(active.floor), active.x, active.y, active.out)} · {P.STATUS[active.layer][active.k]}{active.h ? ` · ${active.h}` : ""}</p>
          <p>{service.amps} panel → {floorName(active.floor)} → {kindName(active)}. Breaker unknown.</p>
          <div className="wire-card-actions">
            {editable && <Button onClick={() => onEdit!(active)}>Edit in plan</Button>}
            <Button onClick={() => trace("")}>Close</Button>
          </div>
        </div> : finding ? <div className="wire-card">
          <strong><b className="wire-num">{issue! + 1}</b>{finding.title}</strong>
          <p>{finding.area} · p. {finding.pages}</p>
          <p>{finding.note}</p>
          <p className={"wire-fix " + finding.fix}><b>{FIX_LABEL[finding.fix]}.</b> {finding.after}</p>
          <div className="wire-card-actions"><Button onClick={() => inspect(null)}>Close</Button></div>
        </div> : <>
          <div className="wire-legend" aria-label="Legend">
            <span><i className="dot" />Existing</span>
            <span><i className="dot hollow" />Needs checking</span>
            {plan && <span><i className="dot ring" />New</span>}
            <span><i className="num">1</i>Inspection finding</span>
          </div>
          <strong>{roomRow ? `${roomRow.name} · ${describe(roomRow)}` : "Drag to rotate · Tap a dot to see what it is"}</strong>
        </>}
        <small>Dashed paths are illustrative. Breakers and hidden routes are unverified.</small>
      </div>
    </div>
    <aside className="wire-info">
      <h2>Electrical</h2>
      <p>{service.line}</p>
      <div className="wire-mode">{["Existing", "Proposed"].map((v, i) => <Button key={v} aria-pressed={plan === !!i} onClick={() => { setPlan(!!i); setRoom(""); showGroup("") }}>{v}</Button>)}</div>
      <p>{plan ? "Your Lights & outlets layout, after the full rewire." : "The house as surveyed, before any changes."}</p>

      <h3>Trace from panel</h3>
      <p>Filter by device use. Colors do not identify breakers.</p>
      <div className="wire-groups">{(Object.entries(colors) as [Group, string][]).map(([name, color]) => <Button key={name} aria-pressed={filter === name} onClick={() => showGroup(filter === name ? "" : name)}>
        <span style={{ background: color }} />{name}
      </Button>)}</div>
      <select aria-label="Trace device" value={active?.id ?? ""} onChange={e => trace(e.target.value)}>
        <option value="">{points.length ? "All " + points.length + " devices in view" : "No matching devices"}</option>
        {points.map(p => <option key={p.id} value={p.id}>{floorName(p.floor)} · {p.name}</option>)}
      </select>

      <div className="wire-heading">
        <h3>Room by room</h3>
        <Button onClick={copySummary}>Copy for electrician</Button>
      </div>
      <p>Tap a room to show only its devices.</p>
      {floors.map(f => {
        const list = rows.filter(r => r.floor === f)
        return list.length ? <div key={f} className="wire-rooms">
          <h4>{floorName(f)}</h4>
          {list.map(r => <button key={r.key} type="button" aria-pressed={room === r.key} onClick={() => showRoom(r)}>
            <span className="name">{r.name}</span>
            <span className="count">{describe(r)}</span>
            <span className="chips">
              {flags(r, plan).map(t => <em key={t}>{t}</em>)}
              {r.findings.map(i => <b key={i} className="wire-num">{i + 1}</b>)}
            </span>
          </button>)}
        </div> : null
      })}

      <h3>Inspection · July 2026</h3>
      <p>The full rewire fixes {fixedCount} of {findings.length} findings. The other {findings.length - fixedCount} need items added to the scope.</p>
      {findings.map((v, i) => <div key={v.area} id={"finding-" + i} className="wire-finding">
        <Button aria-pressed={issue === i} onClick={() => issue === i ? inspect(null) : showIssue(i)}>
          <b className="wire-num">{i + 1}</b>
          <span>{v.title}<small>{v.area} · p. {v.pages}</small><i className={"wire-fix " + v.fix}>{FIX_LABEL[v.fix]}</i></span>
        </Button>
      </div>)}
    </aside>
  </section>
}
