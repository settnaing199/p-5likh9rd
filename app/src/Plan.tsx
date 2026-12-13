/* The floor plan: walls, rooms, furniture, lights and outlets, drawn in plan
 * inches and edited by dragging. Pan by dragging the background or scrolling,
 * zoom with pinch, ctrl + scroll or the buttons. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react"
import {
  bounds, confine, fitText, isFurniture, kindName, level, newId, P, placePoint, r2,
  type AddedWall, type Door, type Item, type Layout, type Point, type Rect,
} from "./core"
import { glyph, marker } from "./glyphs"
import { edit, history, transact, ui, useUI, type Selection } from "./store"
import { updatePresence, useSession, type Peer } from "./sync"

type View = Rect
/** What's on screen, for adding things where the person is looking. */
export const planView = { view: null as View | null, pxPerIn: 1 }

const rect = (r: Rect) => ({ x: r.x, y: r.y, width: r.w, height: r.h })

export function Plan({ layout, readOnly = false }: { layout: Layout; readOnly?: boolean }) {
  const u = useUI(), { peers } = useSession()
  const svgRef = useRef<SVGSVGElement>(null)
  const [view, setViewState] = useState<View | null>(null)
  const [size, setSize] = useState({ w: 800, h: 600 })
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  const viewRef = useRef<View | null>(null)
  const setView = useCallback((v: View) => { viewRef.current = v; setViewState(v) }, [])

  const lv = useMemo(() => level(u.floor, layout.walls), [u.floor, layout.walls])
  const items = useMemo(() => layout.items.filter(i => i.floor === u.floor), [layout.items, u.floor])
  const points = useMemo(() => layout.elec.filter(p => p.floor === u.floor), [layout.elec, u.floor])
  const iw = useMemo(() => P.walls(lv, u.floor) as (Rect & { id: string; label: string; rooms: number[] })[], [lv, u.floor])
  const probs = useMemo(() => P.problems(lv, items) as Map<string, string[]>, [lv, items])
  const hidden = useMemo(() => P.elecProblems(points, items) as Map<string, string[]>, [points, items])
  const pxPerIn = view ? view.w / size.w : 1
  if (!readOnly) { planView.view = view; planView.pxPerIn = pxPerIn }

  // ------------------------------------------------------------ view
  const fit = useCallback(() => {
    const el = svgRef.current; if (!el) return
    const b = bounds(lv), box = { x: b.x - 6, y: b.y - 30, w: b.w + 12, h: b.h + 60 }
    const cw = el.clientWidth || 800, ch = el.clientHeight || 600, pad = 28
    const k = Math.max(box.w / Math.max(cw - pad * 2, 100), box.h / Math.max(ch - pad * 2, 100))
    setView({ x: box.x + box.w / 2 - (cw * k) / 2, y: box.y + box.h / 2 - (ch * k) / 2, w: cw * k, h: ch * k })
  }, [lv, setView])
  // fit the floor when it changes, and while the window resizes until the person pans or zooms
  const touched = useRef(false), fitRef = useRef(fit)
  fitRef.current = fit
  useLayoutEffect(() => { touched.current = false; fit() }, [u.floor])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = svgRef.current; if (!el) return
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth, h = el.clientHeight
      setSize(s => {
        const v = viewRef.current
        if (!touched.current) fitRef.current()
        else if (v && s.w && s.h) setView({ ...v, w: v.w * (w / s.w), h: v.h * (h / s.h) })   // keep the scale, grow the window
        return { w, h }
      })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [setView])
  const zoom = useCallback((f: number, cx?: number, cy?: number) => {
    const v = viewRef.current; if (!v) return
    touched.current = true
    const w = Math.min(Math.max(v.w * f, 40), 4000), k = w / v.w
    const x0 = cx ?? v.x + v.w / 2, y0 = cy ?? v.y + v.h / 2
    setView({ x: x0 - (x0 - v.x) * k, y: y0 - (y0 - v.y) * k, w, h: v.h * k })
  }, [setView])
  useEffect(() => {
    const el = svgRef.current; if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const v = viewRef.current; if (!v) return
      if (e.ctrlKey || e.metaKey) { const p = toPlan(e); zoom(Math.exp(e.deltaY * 0.01), p.x, p.y) }
      else { touched.current = true; const k = v.w / el.clientWidth; setView({ ...v, x: v.x + e.deltaX * k, y: v.y + e.deltaY * k }) }
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [zoom, setView])
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent).detail; if (d === "fit") { touched.current = false; fit() } else zoom(d === "in" ? 0.8 : 1.25) }
    addEventListener("plan-view", on)
    return () => removeEventListener("plan-view", on)
  }, [fit, zoom])

  const toPlan = (e: { clientX: number; clientY: number }) => {
    const el = svgRef.current!, m = el.getScreenCTM()
    if (!m) return { x: 0, y: 0 }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { x: p.x, y: p.y }
  }

  // ------------------------------------------------------------ editing helpers
  const select = (sel: Selection) => ui.set({ sel })
  const wallTool = u.mode === "walls" && (u.tool === "wall-h" || u.tool === "wall-v")
  function wallAt(p: { x: number; y: number }) {
    const r = lv.rooms.find((r: Rect) => P.contains(r, p.x, p.y))
    const o = u.tool === "wall-h" ? "h" : "v", t = 4.5
    if (!r || (o === "h" ? r.h : r.w) < 24 + t) return null
    const at = o === "h" ? Math.min(Math.max(r2(p.y - t / 2), r.y + 12), r.y + r.h - 12 - t)
                         : Math.min(Math.max(r2(p.x - t / 2), r.x + 12), r.x + r.w - 12 - t)
    return { r: r as Rect, o: o as "h" | "v", t, at }
  }
  function doorAt(p: { x: number; y: number }) {
    const w = iw.find(w => !P.isRemoved(u.floor, lv.removed, w) && P.contains({ x: w.x - 6, y: w.y - 6, w: w.w + 12, h: w.h + 12 }, p.x, p.y))
    const d = w && P.doorIn(w, p.x, p.y, u.doorWidth)
    return d && !lv.windows.some((win: Rect) => P.overlaps(win, d)) ? d as Rect : null
  }
  function addWall(p: { x: number; y: number }) {
    const n = wallAt(p); if (!n) return
    const mid = n.at + n.t / 2
    const w: AddedWall = { id: newId(), floor: u.floor, o: n.o, t: n.t, at: n.at, px: n.o === "h" ? p.x : mid, py: n.o === "h" ? mid : p.y }
    transact(() => edit.setWall(layout.id, w))
    ui.set({ sel: { type: "wall", id: w.id }, tool: "select" })
  }
  function addDoor(p: { x: number; y: number }) {
    const d = doorAt(p); if (!d) return
    const own = lv.added.find((a: Rect) => P.contains({ x: a.x - .5, y: a.y - .5, w: a.w + 1, h: a.h + 1 }, d.x + d.w / 2, d.y + d.h / 2))
    const door: Door = own
      ? { id: newId(), floor: u.floor, wall: own.id, off: r2(own.o === "h" ? d.x - own.x : d.y - own.y), dw: Math.max(d.w, d.h) }
      : { id: newId(), floor: u.floor, ...d }
    transact(() => edit.setDoor(layout.id, door))
    ui.set({ sel: { type: "door", id: door.id }, tool: "select" })
  }
  function toggleWall(wid: string) {
    const w = iw.find(w => w.id === wid); if (!w) return
    const own = lv.added.find((a: Rect) => P.within(w, a))
    transact(() => {
      if (own) edit.delWall(layout.id, own.id)
      else if (P.isRemoved(u.floor, layout.walls.removed, w))
        edit.setRemoved(layout.id, layout.walls.removed.filter(id => !(id.startsWith(u.floor + ":") && P.within(w, P.idRect(id)))))
      else edit.setRemoved(layout.id, [...layout.walls.removed, wid])
    })
  }
  function toggleDoor(did: string) {
    const d = lv.doors.find((d: Door) => d.id === did); if (!d) return
    transact(() => { if (d.base) edit.removeDoor(layout.id, did); else edit.delDoor(layout.id, did) })
  }

  /* Slide a door along its wall so its middle follows p. A door the house came
   * with is closed and reopened as a moved door, so "Put back" still works.
   * Returns the id of the door being dragged. */
  function moveDoor(did: string, p: { x: number; y: number }) {
    const cur = lv.doors.find((x: Door & Rect) => x.id === did) as (Door & Rect & { base?: boolean }) | undefined
    if (!cur) return
    const horiz = cur.w >= cur.h, len = horiz ? cur.w : cur.h
    const own = cur.base ? undefined : layout.walls.doors.find(x => x.id === did)
    if (own?.wall) {
      const w = lv.added.find((a: Rect & { id: string }) => a.id === own.wall); if (!w) return
      const off = r2(Math.min(Math.max((horiz ? p.x - w.x : p.y - w.y) - len / 2, 0), (horiz ? w.w : w.h) - len))
      transact(() => edit.setDoor(layout.id, { ...own, off }))
      return did
    }
    const cx = cur.x + cur.w / 2, cy = cur.y + cur.h / 2
    const track = iw.find(w => P.contains({ x: w.x - 1, y: w.y - 1, w: w.w + 2, h: w.h + 2 }, cx, cy)) ?? (() => {
      // an outside wall: the room it opens into sets how far it can slide
      const r = lv.rooms.find((r: Rect) => horiz
        ? cx > r.x && cx < r.x + r.w && (Math.abs(r.y - (cur.y + cur.h)) < 2 || Math.abs(r.y + r.h - cur.y) < 2)
        : cy > r.y && cy < r.y + r.h && (Math.abs(r.x - (cur.x + cur.w)) < 2 || Math.abs(r.x + r.w - cur.x) < 2))
      return r && (horiz ? { x: r.x, y: cur.y, w: r.w, h: cur.h } : { x: cur.x, y: r.y, w: cur.w, h: r.h })
    })()
    if (!track) return
    const at = P.doorIn(track, p.x, p.y, len) as Rect
    const next = horiz ? { x: r2(at.x), y: cur.y, w: cur.w, h: cur.h } : { x: cur.x, y: r2(at.y), w: cur.w, h: cur.h }
    if (lv.windows.some((win: Rect) => P.overlaps(win, next))) return did
    if (cur.base) {
      const moved: Door = { id: newId(), floor: u.floor, ...next, from: did }
      transact(() => { edit.removeDoor(layout.id, did); edit.setDoor(layout.id, moved) })
      ui.set({ sel: { type: "door", id: moved.id } })
      return moved.id
    }
    transact(() => edit.setDoor(layout.id, { ...own!, ...next }))
    return did
  }

  // ------------------------------------------------------------ pointer
  type Drag = {
    kind: "item" | "point" | "wall" | "door" | "pan" | "tool"; id?: string; moved: boolean
    client: { x: number; y: number }; off: { x: number; y: number }; startView?: View; hit?: string
  }
  const drag = useRef<Drag | null>(null)
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d: number; view: View; mid: { x: number; y: number } } | null>(null)

  function onDown(e: RPointerEvent<SVGSVGElement>) {
    if (e.button !== 0 && e.pointerType === "mouse") return
    svgRef.current!.setPointerCapture(e.pointerId)
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touches.current.size === 2) {
      const [a, b] = [...touches.current.values()]
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), view: viewRef.current!, mid: toPlan({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }) }
      endDrag(); return
    }
    const p = toPlan(e), hit = (e.target as Element).closest("[data-hit]")?.getAttribute("data-hit") || ""
    const [type, id] = [hit.slice(0, hit.indexOf(":")), hit.slice(hit.indexOf(":") + 1)]
    const base = { moved: false, client: { x: e.clientX, y: e.clientY }, off: { x: 0, y: 0 }, hit }
    if (readOnly) { drag.current = { kind: "pan", ...base, hit: "", startView: viewRef.current! }; return }
    if (u.mode === "walls" && u.tool !== "select") { drag.current = { kind: "tool", ...base, startView: viewRef.current! }; return }
    if (type === "item") {
      const it = items.find(i => i.id === id)!
      select({ type: "item", id })
      drag.current = it.locked ? { kind: "pan", ...base, startView: viewRef.current! } : { kind: "item", id, ...base, off: { x: p.x - it.x, y: p.y - it.y } }
      return
    }
    if (type === "point") {
      const pt = points.find(x => x.id === id)!
      select({ type: "point", id })
      drag.current = { kind: "point", id, ...base, off: { x: p.x - pt.x, y: p.y - pt.y } }
      return
    }
    if (type === "wall") { select({ type: "wall", id }); drag.current = { kind: "wall", id, ...base }; return }
    if (type === "door") { select({ type: "door", id }); drag.current = { kind: "door", id, ...base }; return }
    drag.current = { kind: "pan", ...base, startView: viewRef.current! }
  }

  function onMove(e: RPointerEvent<SVGSVGElement>) {
    const p = toPlan(e)
    if (!readOnly) updatePresence({ cursor: [Math.round(p.x), Math.round(p.y)] })
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && touches.current.size === 2) {
      const [a, b] = [...touches.current.values()], pc = pinch.current
      const k = pc.d / Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1), el = svgRef.current!
      const w = Math.min(Math.max(pc.view.w * k, 40), 4000), s = w / el.clientWidth
      const mx = (a.x + b.x) / 2 - el.getBoundingClientRect().left, my = (a.y + b.y) / 2 - el.getBoundingClientRect().top
      setView({ x: pc.mid.x - mx * s, y: pc.mid.y - my * s, w, h: pc.view.h * (w / pc.view.w) })
      return
    }
    if (u.mode === "walls" && (u.tool !== "select")) setHover(p)
    const d = drag.current; if (!d) return
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.client.x, e.clientY - d.client.y) < 4) return
      d.moved = true
      if (d.kind !== "pan" && d.kind !== "tool") { history.stopCapturing(); history.captureTimeout = 1e9 }
    }
    if (d.kind === "pan" || d.kind === "tool") {
      touched.current = true
      const v = d.startView!, k = v.w / svgRef.current!.clientWidth
      setView({ ...v, x: v.x - (e.clientX - d.client.x) * k, y: v.y - (e.clientY - d.client.y) * k })
      return
    }
    if (d.kind === "item") {
      const it = layout.items.find(i => i.id === d.id); if (!it) return
      const f = P.footprint(it), n: Item = { ...it, x: r2(p.x - d.off.x), y: r2(p.y - d.off.y) }
      const room = P.effectiveRoom(lv, u.floor, lv.removed, { ...f, x: n.x, y: n.y })
      if (room) Object.assign(n, P.snapRect({ ...f, x: n.x, y: n.y }, room, Math.max(2, 6 * pxPerIn)))
      const c = confine(lv, n, p.x, p.y)
      if (c) transact(() => edit.setItem(layout.id, c))
    } else if (d.kind === "point") {
      const pt = layout.elec.find(x => x.id === d.id); if (!pt) return
      transact(() => edit.setPoint(layout.id, placePoint(lv, pt, p.x - d.off.x, p.y - d.off.y)))
    } else if (d.kind === "wall") {
      const a = layout.walls.added.find(w => w.id === d.id), pl = lv.added.find((w: { id: string }) => w.id === d.id)
      if (!a || !pl) return
      const at = Math.min(Math.max(r2((a.o === "h" ? p.y : p.x) - a.t / 2), pl.min), pl.max)
      transact(() => edit.setWall(layout.id, { ...a, at, ...(a.o === "h" ? { py: at + a.t / 2 } : { px: at + a.t / 2 }) }))
    } else if (d.kind === "door") {
      const id = moveDoor(d.id!, p); if (id) d.id = id
    }
  }

  function endDrag() {
    const d = drag.current; drag.current = null
    if (d?.moved && d.kind !== "pan" && d.kind !== "tool") { history.captureTimeout = 400; history.stopCapturing() }
    return d
  }
  function onUp(e: RPointerEvent<SVGSVGElement>) {
    touches.current.delete(e.pointerId)
    if (touches.current.size < 2) pinch.current = null
    const d = endDrag(); if (!d || d.moved) return
    const p = toPlan(e)
    if (d.kind === "tool") {
      if (u.tool === "door") addDoor(p)
      else if (u.tool === "remove") {
        if (d.hit?.startsWith("x-wall:")) toggleWall(d.hit.slice(7))
        else if (d.hit?.startsWith("x-door:")) toggleDoor(d.hit.slice(7))
      } else addWall(p)
      return
    }
    if (d.kind === "pan" && !d.hit && !readOnly) select(null)
  }

  // ------------------------------------------------------------ drawing
  if (!view) return <svg ref={svgRef} className="plan" aria-label="Floor plan" />
  const b = bounds(lv), fs = Math.max(5, view.w / 90)
  const dim = u.mode !== "furniture"
  const sel = readOnly ? null : u.sel
  const others = readOnly ? [] : peers.filter(pe => pe.layoutId === layout.id && pe.floor === u.floor)

  return (
    <svg
      ref={svgRef} className={`plan${readOnly ? " readonly" : ""} mode-${u.mode}${u.mode === "walls" && u.tool !== "select" ? " tool" : ""}`}
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} aria-label="Floor plan" role="img"
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onPointerLeave={() => { setHover(null); if (!readOnly) updatePresence({ cursor: null }) }}
    >
      <defs>
        <pattern id="grid" width="12" height="12" patternUnits="userSpaceOnUse">
          <path d="M12 0H0V12" fill="none" stroke="var(--grid)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </pattern>
      </defs>
      {lv.blocks.map((r: Rect, i: number) => <rect key={"b" + i} className="wall" {...rect(r)} />)}
      {lv.rooms.map((r: Rect, i: number) => <rect key={"r" + i} className="room" {...rect(r)} />)}
      {lv.rooms.map((r: Rect, i: number) => <rect key={"g" + i} fill="url(#grid)" {...rect(r)} />)}
      {/* added walls under the doors, so a door cuts its opening through them */}
      {lv.added.map((a: Rect & { id: string }) => (
        <rect key={a.id} className={`awall${sel?.id === a.id ? " sel" : ""}`} {...rect(a)} data-hit={`wall:${a.id}`} />
      ))}
      {lv.doors.map((d: Rect & { id: string }) => <DoorShape key={d.id} d={d} L={lv} />)}
      {iw.filter(w => P.isRemoved(u.floor, lv.removed, w)).map(w => <rect key={w.id} className="gonewall" {...rect(w)} />)}
      {lv.windows.map((r: Rect, i: number) => <rect key={"w" + i} className="win" {...rect(r)} />)}
      <RoomLabels L={lv} />
      {u.mode === "walls" && lv.doors.map((d: Rect & { id: string }) => (
        <rect key={"hd" + d.id} className={`adoor${sel?.id === d.id ? " sel" : ""}`} {...rect({ x: d.x - 3, y: d.y - 3, w: d.w + 6, h: d.h + 6 })} data-hit={`door:${d.id}`} />
      ))}
      <text className="compass" x={b.x + b.w / 2} y={b.y + b.h + 22} fontSize={8}>STREET · FRONT</text>
      <text className="compass" x={b.x + b.w / 2} y={b.y - 12} fontSize={8}>BACKYARD · REAR</text>

      <g className={dim ? "furniture faded" : "furniture"}>
        {items.filter(it => !(u.hideFurniture && isFurniture(it))).sort((a, c) => (c.soft ? 1 : 0) - (a.soft ? 1 : 0) || Number(a.id === sel?.id) - Number(c.id === sel?.id)).map(it => (
          <ItemShape key={it.id} it={it} selected={sel?.id === it.id} bad={u.mode === "furniture" && probs.has(it.id)} />
        ))}
      </g>
      {/* While arranging furniture, lights show as small outlines so you can work around them. */}
      {u.mode === "furniture" && !u.hideFurniture && <g className="ghost-pts" aria-hidden="true">
        {points.filter(p => p.layer === "light" && p.f !== "switch").map(p => <g key={p.id} transform={`translate(${p.x} ${p.y}) scale(${pxPerIn})`}>
          <circle r="5" />
        </g>)}
      </g>}
      {u.mode === "furniture" && sel?.type === "item" && (() => {
        const it = items.find(i => i.id === sel.id)
        return it ? <Dims it={it} L={lv} items={items} pxPerIn={pxPerIn} fs={fs} /> : null
      })()}
      {u.mode === "electrical" && [...points].sort((a, c) => Number(a.id === sel?.id) - Number(c.id === sel?.id)).map(p => (
        <g key={p.id} className={`pt${sel?.id === p.id ? " sel" : ""}${hidden.has(p.id) ? " hit" : ""}`}
          transform={`translate(${p.x} ${p.y}) scale(${pxPerIn})`} data-hit={`point:${p.id}`}>
          <title>{`${p.name} · ${kindName(p)} · ${P.STATUS[p.layer][p.k]}`}</title>
          <g dangerouslySetInnerHTML={{ __html: marker(p) }} />
        </g>
      ))}
      {u.mode === "walls" && u.tool === "remove" && <>
        {iw.map(w => <rect key={"x" + w.id} className="wedit" {...rect(w)} data-hit={`x-wall:${w.id}`}><title>{w.label}</title></rect>)}
        {lv.doors.map((d: Rect & { id: string }) => <rect key={"xd" + d.id} className="dedit" {...rect(d)} data-hit={`x-door:${d.id}`} />)}
      </>}
      {hover && wallTool && (() => {
        const n = wallAt(hover); if (!n) return null
        const { r, o, t, at } = n
        return o === "h" ? <g className="preview-g">
          <rect className="preview" {...rect({ x: r.x, y: at, w: r.w, h: t })} />
          <text className="ptext" x={hover.x} y={at - fs * .6} fontSize={fs}>↑ {P.fmtLen(at - r.y)}</text>
          <text className="ptext" x={hover.x} y={at + t + fs * 1.2} fontSize={fs}>↓ {P.fmtLen(r.y + r.h - at - t)}</text>
        </g> : <g className="preview-g">
          <rect className="preview" {...rect({ x: at, y: r.y, w: t, h: r.h })} />
          <text className="ptext" x={at - fs * 2.4} y={hover.y} fontSize={fs}>{P.fmtLen(at - r.x)}</text>
          <text className="ptext" x={at + t + fs * 2.4} y={hover.y} fontSize={fs}>{P.fmtLen(r.x + r.w - at - t)}</text>
        </g>
      })()}
      {hover && u.mode === "walls" && u.tool === "door" && (() => { const d = doorAt(hover); return d ? <rect className="preview" {...rect(d)} /> : null })()}
      {others.map(pe => <PeerMarks key={pe.id} peer={pe} items={items} points={u.mode === "electrical" ? points : []} k={pxPerIn} />)}
    </svg>
  )
}

function DoorShape({ d, L }: { d: Rect; L: { rooms: Rect[] } }) {
  const v = d.w < d.h, len = Math.max(d.w, d.h), cx = d.x + d.w / 2, cy = d.y + d.h / 2
  const inRoom = (x: number, y: number) => L.rooms.some(r => P.contains(r, x, y))
  const dir = v ? (inRoom(d.x + d.w + 3, cy) || !inRoom(d.x - 3, cy) ? 1 : -1) : (inRoom(cx, d.y + d.h + 3) || !inRoom(cx, d.y - 3) ? 1 : -1)
  const swing = len > 40 ? null : v
    ? (dir > 0 ? `M${d.x + d.w} ${d.y + d.h}A${len} ${len} 0 0 0 ${d.x + d.w + len} ${d.y}L${d.x + d.w} ${d.y}`
              : `M${d.x} ${d.y + d.h}A${len} ${len} 0 0 1 ${d.x - len} ${d.y}L${d.x} ${d.y}`)
    : (dir > 0 ? `M${d.x + d.w} ${d.y + d.h}A${len} ${len} 0 0 1 ${d.x} ${d.y + d.h + len}L${d.x} ${d.y + d.h}`
              : `M${d.x + d.w} ${d.y}A${len} ${len} 0 0 0 ${d.x} ${d.y - len}L${d.x} ${d.y}`)
  return <>
    <rect className="door" {...rect(d)} />
    {v ? <line className="doorline" x1={cx} y1={d.y} x2={cx} y2={d.y + d.h} /> : <line className="doorline" x1={d.x} y1={cy} x2={d.x + d.w} y2={cy} />}
    {swing && <path className="swing" d={swing} />}
  </>
}

function RoomLabels({ L }: { L: unknown }) {
  return <>{P.spaces(L).filter((s: { label: boolean }) => s.label).map((sp: Rect & { name: string; rect: boolean; sqft: number; lw: number; cx: number; cy: number }) => {
    const size = sp.rect ? `${P.fmtLen(sp.w)} × ${P.fmtLen(sp.h)} · ` : ""
    const room = sp.name.toUpperCase(), dimT = `${size}${Math.round(sp.sqft)} sq ft`, lw = sp.lw * 0.9
    const fs = Math.max(4.5, Math.min(9, lw / (room.length * 0.68))), ds = Math.max(4, Math.min(7, lw / (dimT.length * 0.56)))
    return <g key={sp.name + sp.cx}>
      <text className="rlabel" x={sp.cx} y={sp.cy} fontSize={fs}>{fitText(room, lw, fs, 0.68, true)}</text>
      <text className="rdim" x={sp.cx} y={sp.cy + fs * 0.6 + ds * 0.9} fontSize={ds}>{fitText(dimT, lw, ds)}</text>
    </g>
  })}</>
}

function ItemShape({ it, selected, bad }: { it: Item; selected: boolean; bad: boolean }) {
  const f = P.footprint(it), cx = f.x + f.w / 2, cy = f.y + f.h / 2
  const m = Math.min(f.w, f.h), tr = it.rot > 90 ? it.rot - 180 : it.rot
  const base = Math.max(3.2, Math.min(7.5, m * 0.17)), name = it.name || "Untitled"
  const fs = Math.max(base * 0.75, Math.min(base, (it.w / Math.max(4, name.length)) * 1.7))
  const cls = ["item", selected && "sel", bad && "hit", it.locked && "locked", it.soft && "soft"].filter(Boolean).join(" ")
  return (
    <g className={cls} data-hit={`item:${it.id}`}>
      <title>{`${name} · ${r2(it.w)}″ × ${r2(it.d)}″`}</title>
      <g className="body" transform={`translate(${cx} ${cy}) rotate(${it.rot})`} dangerouslySetInnerHTML={{ __html: glyph(it.kind, it.w, it.d) }} />
      {m >= 14 && <g transform={`translate(${cx} ${cy}) rotate(${tr})`}>
        <text className="ilabel" y={0} fontSize={fs}>{fitText(name, it.w * 0.92, fs)}</text>
        <text className="isize" y={fs * 1.15} fontSize={fs * 0.85}>{r2(it.w)}×{r2(it.d)}</text>
      </g>}
    </g>
  )
}

export function gapsFor(it: Item, L: { removed: string[]; key: string }, items: Item[]) {
  const f = P.footprint(it)
  const room = P.effectiveRoom(L, L.key, L.removed, f) || bounds(L)
  const others = items.filter(o => o.id !== it.id && !o.soft && o.floor === it.floor).map(P.footprint)
  return { f, room, g: P.gaps(f, room, others) as { left: number; right: number; top: number; bottom: number } }
}

function Dims({ it, L, items, pxPerIn, fs }: { it: Item; L: { removed: string[]; key: string }; items: Item[]; pxPerIn: number; fs: number }) {
  const { f, g } = gapsFor(it, L, items), cx = f.x + f.w / 2, cy = f.y + f.h / 2
  const seg = (k: string, x1: number, y1: number, x2: number, y2: number, v: number, tx: number, ty: number) => v <= 0.25 ? null : (
    <g key={k}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      {v / pxPerIn >= 34 && <text x={tx} y={ty} fontSize={fs}>{P.fmtLen(v)}</text>}
    </g>
  )
  return <g className="dim">
    {seg("l", f.x - g.left, cy, f.x, cy, g.left, f.x - g.left / 2, cy - fs * 0.5)}
    {seg("r", f.x + f.w, cy, f.x + f.w + g.right, cy, g.right, f.x + f.w + g.right / 2, cy - fs * 0.5)}
    {seg("t", cx, f.y - g.top, cx, f.y, g.top, cx + fs * 1.8, f.y - g.top / 2 + fs * 0.35)}
    {seg("b", cx, f.y + f.h, cx, f.y + f.h + g.bottom, g.bottom, cx + fs * 1.8, f.y + f.h + g.bottom / 2 + fs * 0.35)}
  </g>
}

function PeerMarks({ peer, items, points, k }: { peer: Peer; items: Item[]; points: Point[]; k: number }) {
  const it = peer.sel ? items.find(i => i.id === peer.sel) : null
  const pt = peer.sel ? points.find(p => p.id === peer.sel) : null
  const f = it ? P.footprint(it) : null
  return <g className="peer" style={{ color: peer.color }}>
    {f && <rect className="peer-sel" {...rect({ x: f.x - 2 * k, y: f.y - 2 * k, w: f.w + 4 * k, h: f.h + 4 * k })} />}
    {pt && <circle className="peer-sel" cx={pt.x} cy={pt.y} r={14 * k} />}
    {peer.cursor && <g transform={`translate(${peer.cursor[0]} ${peer.cursor[1]}) scale(${k})`}>
      <path d="M0 0L0 16L4.5 12L7.5 19L10 18L7 11L13 11Z" fill="currentColor" stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" />
      <text x={14} y={24} className="peer-name" fill="#fff" stroke="currentColor">{peer.name}</text>
      <text x={14} y={24} className="peer-name" fill="#fff">{peer.name}</text>
    </g>}
  </g>
}

