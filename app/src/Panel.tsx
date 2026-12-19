/* The panel beside the plan: what to add, the selected thing's details, and
 * what needs attention. Its contents follow the mode and the selection. */
import { useMemo, useState, type ReactNode } from "react"
import { Button } from "@ui-sdk/react/button"
import { Field, FieldLabel } from "@ui-sdk/react/field"
import { Input } from "@ui-sdk/react/input"
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control"
import { Select, SelectContent, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@ui-sdk/react/select"
import { Textarea } from "@ui-sdk/react/textarea"
import {
  bounds, confine, kindName, level, newId, P, placePoint, r2, spaceAt,
  type Door, type Item, type Layout, type Point, type Rect, type Tool,
} from "./core"
import { ECOL, glyph, marker, typeIcon } from "./glyphs"
import { gapsFor, planView } from "./Plan"
import { edit, transact, ui, useUI } from "./store"

type Entry = [string, string, number, number]
type ElecEntry = [string, "light" | "outlet", string]

export function Panel({ layout }: { layout: Layout }) {
  const u = useUI()
  const it = u.sel?.type === "item" ? layout.items.find(i => i.id === u.sel!.id) : undefined
  const pt = u.sel?.type === "point" ? layout.elec.find(p => p.id === u.sel!.id) : undefined
  if (u.mode === "walls") return <WallsPanel layout={layout} />
  if (u.mode === "electrical") return pt ? <PointPanel p={pt} layout={layout} /> : <ElecPanel layout={layout} />
  return it ? <ItemPanel it={it} layout={layout} /> : <Library layout={layout} />
}

/** Where to put something new: the room in the middle of the screen. */
function dropSpot(layout: Layout, w: number, h: number) {
  const { floor } = ui.get(), L = level(floor, layout.walls), v = planView.view
  const c = v ? { x: v.x + v.w / 2, y: v.y + v.h / 2 } : { x: 0, y: 0 }
  const room = spaceAt(L, c.x, c.y) ||
    [...L.rooms].filter((r: Rect & { label: boolean }) => r.label).sort((a: Rect, b: Rect) =>
      Math.hypot(a.x + a.w / 2 - c.x, a.y + a.h / 2 - c.y) - Math.hypot(b.x + b.w / 2 - c.x, b.y + b.h / 2 - c.y))[0]
  const inside = room && P.contains(room, c.x, c.y)
  return { L, x: inside ? c.x : room.x + room.w / 2, y: inside ? c.y : room.y + room.h / 2, w, h }
}

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return <section className="sec">
    <header><h3>{title}</h3>{aside}</header>
    {children}
  </section>
}

// ---------------------------------------------------------------- furniture
function Icon({ kind, w, d, soft }: { kind: string; w: number; d: number; soft?: boolean }) {
  const s = 22 / Math.max(w, d)
  return <svg className={`ico${soft ? " soft" : ""}`} viewBox="-14 -14 28 28" aria-hidden="true">
    <g className="body" transform={`scale(${s})`} dangerouslySetInnerHTML={{ __html: glyph(kind, w, d) }} />
  </svg>
}

function Library({ layout }: { layout: Layout }) {
  const [q, setQ] = useState("")
  const u = useUI()
  const groups = useMemo(() => (P.CATALOG as [string, Entry[]][]).map(([g, list]) =>
    [g, list.filter(e => !q || `${g} ${e[0]}`.toLowerCase().includes(q.toLowerCase()))] as const).filter(([, l]) => l.length), [q])
  const L = level(u.floor, layout.walls)
  const items = layout.items.filter(i => i.floor === u.floor)
  const probs = P.problems(L, items) as Map<string, string[]>

  function add([name, kind, w, d]: Entry) {
    const s = dropSpot(layout, w, d)
    let it: Item = { id: newId(), name, kind, floor: u.floor, rot: 0, w, d, x: r2(s.x - w / 2), y: r2(s.y - d / 2), ...(kind === "rug" ? { soft: true } : {}) }
    it = confine(s.L, it, s.x, s.y) || it
    transact(() => edit.setItem(layout.id, it))
    ui.set({ sel: { type: "item", id: it.id } })
  }

  return <div className="panel-body">
    {probs.size > 0 && <Section title="Needs a look">
      <ul className="issues">{[...probs].map(([id, why]) => {
        const it = items.find(i => i.id === id)
        return <li key={id}><button type="button" className="link" onClick={() => ui.set({ sel: { type: "item", id } })}>{it?.name}</button> {why.join(", ")}</li>
      })}</ul>
    </Section>}
    <div className="search">
      <Input type="search" aria-label="Search furniture" placeholder="Search furniture and fixtures" value={q} onValueChange={v => setQ(v)} />
    </div>
    <p className="hint">Click to add it to the room in the middle of the screen, then drag it into place.</p>
    {groups.map(([g, list]) => <Section key={g} title={g}>
      <div className="cat-list">{list.map(e => (
        <button key={e[0]} type="button" className="cat" onClick={() => add(e)}>
          <Icon kind={e[1]} w={e[2]} d={e[3]} soft={e[1] === "rug"} />
          <span className="cn">{e[0]}</span>
          <small>{P.fmtLen(e[2])} × {P.fmtLen(e[3])}</small>
        </button>
      ))}</div>
    </Section>)}
    {!groups.length && <p className="hint">Nothing matches “{q}”. Add a <button type="button" className="link" onClick={() => add(["Custom box", "box", 24, 24])}>custom box</button> and size it.</p>}
  </div>
}

function LenInput({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  const commit = () => {
    if (text === null) return
    const n = P.parseLen(text)
    setText(null)
    if (n != null && n >= 0) onCommit(n)
  }
  return <Field className="field">
    <FieldLabel>{label}</FieldLabel>
    <Input value={text ?? P.fmtLen(value)} onValueChange={v => setText(v)} onBlur={commit}
      onKeyDown={e => { if (e.key === "Enter") commit(); if (e.key === "Escape") setText(null) }} />
  </Field>
}

function TextInput({ label, value, onCommit, multiline }: { label: string; value: string; onCommit: (s: string) => void; multiline?: boolean }) {
  const [text, setText] = useState<string | null>(null)
  const commit = () => { if (text !== null && text.trim() !== value) onCommit(text.trim()); setText(null) }
  return <Field className="field">
    <FieldLabel>{label}</FieldLabel>
    {multiline
      ? <Textarea value={text ?? value} onValueChange={v => setText(v)} onBlur={commit} rows={3} />
      : <Input value={text ?? value} onValueChange={v => setText(v)} onBlur={commit}
          onKeyDown={e => { if (e.key === "Enter") commit(); if (e.key === "Escape") setText(null) }} />}
  </Field>
}

const TypeIcon = ({ f }: { f: string }) =>
  <svg className="type-ico" viewBox="0 0 24 24" aria-hidden="true"><g dangerouslySetInnerHTML={{ __html: typeIcon(f) }} /></svg>

function Choice<T extends string>({ label, value, items, onChange, icons }: {
  label: string; value: T; items: { value: T; label: string }[]; onChange: (v: T) => void
  /** Show each option's light or outlet icon beside it. */
  icons?: boolean
}) {
  return <Select value={value} onValueChange={v => { if (v) onChange(v as T) }} items={items}>
    <SelectLabel className="label">{label}</SelectLabel>
    <SelectTrigger className={`select${icons ? " with-icons" : ""}`}>{icons && <TypeIcon f={value} />}<SelectValue /></SelectTrigger>
    <SelectContent>{items.map(i => <SelectItem key={i.value} value={i.value} className={icons ? "with-icons" : undefined}>
      {icons && <TypeIcon f={i.value} />}{i.label}</SelectItem>)}</SelectContent>
  </Select>
}

function ItemPanel({ it, layout }: { it: Item; layout: Layout }) {
  const L = level(it.floor, layout.walls)
  const set = (n: Item) => transact(() => edit.setItem(layout.id, confine(L, n) || n))
  const { room, g, f } = gapsFor(it, L, layout.items)
  const tight = it.soft ? [] : layout.items.flatMap(other => {
    if (other.floor !== it.floor || other.id === it.id || other.soft) return []
    const neighbor = P.footprint(other)
    if (!P.overlaps(room, neighbor)) return []
    const distance = P.sideGap(f, neighbor)
    return distance > .25 && distance < 18 ? [P.fmtLen(distance) + " to " + other.name] : []
  })
  const probs = (P.problems(L, layout.items.filter(i => i.floor === it.floor)) as Map<string, string[]>).get(it.id)
  const alts = (P.alternatives(it.kind) as Entry[]).filter(e => e[0] !== it.name)
  const gap = (k: "left" | "right" | "top" | "bottom", v: number) => {
    const d = v - g[k]
    set({ ...it, ...(k === "left" ? { x: it.x + d } : k === "right" ? { x: it.x - d } : k === "top" ? { y: it.y + d } : { y: it.y - d }) })
  }
  const dup = () => {
    const n = confine(L, { ...it, id: newId(), x: it.x + 12, y: it.y + 12, locked: undefined }) || { ...it, id: newId() }
    transact(() => edit.setItem(layout.id, n)); ui.set({ sel: { type: "item", id: n.id } })
  }
  return <div className="panel-body">
    <div className="inspect-head">
      <Icon kind={it.kind} w={it.w} d={it.d} soft={it.soft} />
      <div><h2>{it.name}</h2><p className="muted">{room?.name ?? "Outside the rooms"}</p></div>
    </div>
    {probs && <p className="warn">{probs.join(", ")}.</p>}
    {it.locked ? <p className="hint">Part of the house; it stays where it is.</p> : <>
      <TextInput label="Name" value={it.name} onCommit={name => set({ ...it, name: name || "Untitled" })} />
      <div className="two">
        <LenInput label="Width" value={it.w} onCommit={w => w > 0 && set({ ...it, w })} />
        <LenInput label="Depth" value={it.d} onCommit={d => d > 0 && set({ ...it, d })} />
      </div>
      {!it.soft && <LenInput label={P.isTV(it) ? "Stand height" : it.ht == null ? "Height (estimated)" : "Height"} value={P.height(it)} onCommit={ht => ht > 0 && ht <= 1200 && set({ ...it, ht })} />}
      {["sofa","chair","sidechair","rug","table","desk","coffee","shoebench","tray","round","box","tv","sink"].includes(it.kind) && room?.name !== "Kitchen" &&
        <label>3D color <input type="color" value={it.color ?? "#bc885d"} onChange={e=>set({...it,color:e.target.value})} /></label>}
      {P.isTV(it) && <p className="hint">Includes a {Math.round(P.screenWidth(it)*Math.hypot(16,9)/16)}″ TV and soundbar.</p>}
      <p className="hint">Catalog sizes are estimates. {it.kind === "bed" ? "Use the outside of the frame, including the headboard." : "Check the full outside dimensions before buying."}</p>
      {alts.length > 0 && <Choice label="Change to" value={"" as string}
        items={[{ value: "", label: "Same kind, other sizes…" }, ...alts.map(e => ({ value: e[0], label: `${e[0]} · ${P.fmtLen(e[2])} × ${P.fmtLen(e[3])}` }))]}
        onChange={v => { const e = alts.find(a => a[0] === v); if (e) set(P.swapItem(it, e, room)) }} />}
      <Section title="Space around it">
        <p className="hint">Nearest wall or solid item in each direction. Drawers and door swings need extra space.</p>
        {tight.length > 0 && <p className="warn">{tight.join(" · ")}. Check walking space and drawer clearance.</p>}
        <div className="two">
          <LenInput label="To the left" value={g.left} onCommit={v => gap("left", v)} />
          <LenInput label="To the right" value={g.right} onCommit={v => gap("right", v)} />
          <LenInput label="To the rear" value={g.top} onCommit={v => gap("top", v)} />
          <LenInput label="To the front" value={g.bottom} onCommit={v => gap("bottom", v)} />
        </div>
      </Section>
      <div className="row">
        <Button onClick={() => set(P.rotateItem(it))}>Rotate <kbd>R</kbd></Button>
        <Button onClick={dup}>Duplicate <kbd>D</kbd></Button>
        <Button className="danger" onClick={() => { transact(() => edit.delItem(layout.id, it.id)); ui.set({ sel: null }) }}>Delete</Button>
      </div>
    </>}
    <p className="hint keys">Drag to move · arrows nudge 1″, with Shift 1′ · Esc to deselect</p>
  </div>
}

// ---------------------------------------------------------------- electrical
function Marker({ p }: { p: { k: string; f: string; layer: string } }) {
  return <svg className="mk" viewBox="-14 -14 28 28" aria-hidden="true"><g dangerouslySetInnerHTML={{ __html: marker(p) }} /></svg>
}

function ElecPanel({ layout }: { layout: Layout }) {
  const u = useUI()
  const L = level(u.floor, layout.walls)
  const pts = layout.elec.filter(p => p.floor === u.floor)
  const dark = P.darkRooms(L, pts) as string[]
  const hidden = P.elecProblems(pts, layout.items.filter(i => i.floor === u.floor)) as Map<string, string[]>
  function add(e: ElecEntry) {
    const s = dropSpot(layout, 0, 0)
    const p = placePoint(L, P.newPoint(e, u.floor, 0, 0, newId()), s.x, s.y)
    transact(() => edit.setPoint(layout.id, p))
    ui.set({ sel: { type: "point", id: p.id } })
  }
  const counts = (layer: "light" | "outlet") => Object.entries(P.STATUS[layer] as Record<string, string>)
    .map(([k, label]) => ({ k, label, n: pts.filter(p => p.layer === layer && p.k === k).length })).filter(c => c.n)
  return <div className="panel-body">
    {(dark.length > 0 || hidden.size > 0) && <Section title="Needs a look">
      <ul className="issues">
        {dark.map(r => <li key={r}><b>{r}</b> has no light.</li>)}
        {[...hidden].map(([id]) => <li key={id}><button type="button" className="link" onClick={() => ui.set({ sel: { type: "point", id } })}>
          {pts.find(p => p.id === id)?.name}</button> is behind furniture.</li>)}
      </ul>
    </Section>}
    {(["light", "outlet"] as const).map(layer => <Section key={layer} title={layer === "light" ? "Lights on this floor" : "Outlets on this floor"}>
      <ul className="legend">{counts(layer).map(c => <li key={c.k}>
        <Marker p={{ k: c.k, f: c.k === "switch" || c.k === "newswitch" ? "switch" : "", layer }} /><span>{c.label}</span><b>{c.n}</b>
      </li>)}</ul>
    </Section>)}
    {(P.ELEC_CATALOG as [string, ElecEntry[]][]).map(([g, list]) => <Section key={g} title={`Add ${g.toLowerCase()}`}>
      <div className="cat-list">{list.map(e => (
        <button key={e[0]} type="button" className="cat" onClick={() => add(e)}>
          <TypeIcon f={e[2]} /><span className="cn">{e[0]}</span>
        </button>
      ))}</div>
    </Section>)}
    <p className="hint">From the <a href="../index.html">electrical walkthrough</a> of the house. Outlets and switches snap to the nearest wall.</p>
  </div>
}

function PointPanel({ p, layout }: { p: Point; layout: Layout }) {
  const L = level(p.floor, layout.walls)
  const set = (n: Point) => transact(() => edit.setPoint(layout.id, n))
  // "ceiling" is an older name for "flush": list it only for a point that still uses it
  const types = Object.entries((p.layer === "light" ? P.LIGHT_TYPES : P.OUTLET_TYPES) as Record<string, string>)
    .filter(([value]) => value !== "ceiling" || p.f === "ceiling").map(([value, label]) => ({ value, label }))
  const statuses = Object.entries(P.STATUS[p.layer] as Record<string, string>).map(([value, label]) => ({ value, label }))
  const room = P.roomAt(L, p.x, p.y)
  const hidden = (P.elecProblems(layout.elec.filter(x => x.floor === p.floor), layout.items.filter(i => i.floor === p.floor)) as Map<string, string[]>).get(p.id)
  return <div className="panel-body">
    <div className="inspect-head">
      <Marker p={p} />
      <div><h2>{p.name}</h2><p className="muted">{kindName(p)} · {room?.name ?? "Outside"}</p></div>
    </div>
    {hidden && <p className="warn">{hidden.join(", ")}.</p>}
    <TextInput label="Name" value={p.name} onCommit={name => set({ ...p, name: name || "Untitled" })} />
    <Choice label="Type" value={p.f} items={types} icons onChange={f => set(placePoint(L, { ...p, f }, p.x, p.y))} />
    <Choice label="Status" value={p.k} items={statuses} onChange={k => set({ ...p, k })} />
    <TextInput label="Height" value={p.h} onCommit={h => set({ ...p, h })} />
    <TextInput label="Notes" value={p.notes} multiline onCommit={notes => set({ ...p, notes })} />
    {p.src && <p className="hint">Seen in: {p.src}</p>}
    <div className="row">
      <Button onClick={() => { const n = { ...p, id: newId(), x: p.x + 12 }; set(n); ui.set({ sel: { type: "point", id: n.id } }) }}>Duplicate</Button>
      <Button className="danger" onClick={() => { transact(() => edit.delPoint(layout.id, p.id)); ui.set({ sel: null }) }}>Delete</Button>
    </div>
    <p className="legend-inline"><span style={{ color: ECOL[p.k] }}>●</span> {P.STATUS[p.layer][p.k]}</p>
  </div>
}

// ---------------------------------------------------------------- walls
const TOOLS: { value: Tool; label: string; hint: string }[] = [
  { value: "select", label: "Select", hint: "Drag a door to slide it along its wall. Click a wall you added to move or delete it." },
  { value: "wall-h", label: "Wall ─", hint: "Click inside a room to add a wall running left to right across it." },
  { value: "wall-v", label: "Wall │", hint: "Click inside a room to add a wall running front to back across it." },
  { value: "door", label: "Door", hint: "Click on a wall to cut a door into it." },
  { value: "remove", label: "Remove", hint: "Click a wall (orange) or door (red) to take it out. Click again to put it back." },
]

function WallsPanel({ layout }: { layout: Layout }) {
  const u = useUI()
  const L = level(u.floor, layout.walls)
  const iw = P.walls(L, u.floor) as (Rect & { id: string; label: string })[]
  const removed = iw.filter(w => P.isRemoved(u.floor, L.removed, w))
  const added = layout.walls.added.filter(a => a.floor === u.floor)
  const doors = layout.walls.doors.filter(d => d.floor === u.floor)
  const goneDoors = layout.walls.removedDoors.filter(id => id.startsWith(u.floor + ":") && !doors.some(d => d.from === id))
  const sw = u.sel?.type === "wall" ? added.find(a => a.id === u.sel!.id) : undefined
  const sd = u.sel?.type === "door" ? L.doors.find((d: Door & Rect) => d.id === u.sel!.id) as (Door & Rect & { base?: boolean }) | undefined : undefined
  const restore = (w: Rect) => transact(() => edit.setRemoved(layout.id, layout.walls.removed.filter(id => !(id.startsWith(u.floor + ":") && P.within(w, P.idRect(id))))))
  const b = bounds(L)
  return <div className="panel-body">
    <SegmentedControl aria-label="Wall tool" value={u.tool} onValueChange={v => v && ui.set({ tool: v as Tool, sel: null })} className="seg tools">
      <SegmentedControlIndicator />
      {TOOLS.map(t => <SegmentedControlItem key={t.value} value={t.value}>{t.label}</SegmentedControlItem>)}
    </SegmentedControl>
    <p className="hint">{TOOLS.find(t => t.value === u.tool)?.hint}</p>
    {u.tool === "door" && <Choice label="Door width" value={String(u.doorWidth)}
      items={[24, 28, 30, 32, 36].map(n => ({ value: String(n), label: `${n}″ door` }))} onChange={v => ui.set({ doorWidth: +v })} />}
    {sw && <Section title="Wall you added">
      <p className="muted">{P.fmtLen(sw.t)} thick · drag it to move it</p>
      <div className="row"><Button className="danger" onClick={() => { transact(() => edit.delWall(layout.id, sw.id)); ui.set({ sel: null }) }}>Delete wall</Button></div>
    </Section>}
    {sd && <Section title={sd.base || sd.from ? "Door" : "Door you added"}>
      <p className="muted">{P.fmtLen(Math.max(sd.w, sd.h))} wide · drag it to slide it along the wall</p>
      <div className="row"><Button className="danger" onClick={() => {
        transact(() => { if (sd.base) edit.removeDoor(layout.id, sd.id); else edit.delDoor(layout.id, sd.id) }); ui.set({ sel: null })
      }}>Remove door</Button></div>
    </Section>}
    <Section title="Changes on this floor">
      {!removed.length && !added.length && !doors.length && !goneDoors.length
        ? <p className="hint">None yet. The walls are as they are today.</p>
        : <ul className="changes">
          {removed.map(w => <li key={w.id}><span>Opened up {w.label}</span><Button onClick={() => restore(w)}>Put back</Button></li>)}
          {added.map(a => <li key={a.id}><span>New wall {a.o === "h" ? "─" : "│"} {P.fmtLen(a.o === "h" ? a.at - b.y : a.at - b.x)} from the {a.o === "h" ? "rear" : "left"}</span>
            <Button onClick={() => transact(() => edit.delWall(layout.id, a.id))}>Undo</Button></li>)}
          {doors.map(d => <li key={d.id}><span>{d.from ? "Moved a door" : "New door"}{d.dw || d.w ? ` · ${P.fmtLen(d.dw ?? Math.max(d.w ?? 0, d.h ?? 0))}` : ""}</span>
            <Button onClick={() => transact(() => { edit.delDoor(layout.id, d.id); if (d.from) edit.restoreDoor(layout.id, d.from) })}>Undo</Button></li>)}
          {goneDoors.map(id => <li key={id}><span>Closed a doorway</span><Button onClick={() => transact(() => edit.restoreDoor(layout.id, id))}>Put back</Button></li>)}
        </ul>}
    </Section>
  </div>
}
