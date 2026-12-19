import { lazy, Suspense, useEffect, useState } from "react"
import { Button } from "@ui-sdk/react/button"
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@ui-sdk/react/dialog"
import { Field, FieldLabel } from "@ui-sdk/react/field"
import { Input } from "@ui-sdk/react/input"
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control"
import { Toast, ToastAction, ToastDescription, ToastRegion, ToastTitle, toast } from "@ui-sdk/react/toast"
import { FloorPlanRoot } from "./agent"
import { FLOORS, isFurniture, level, newId, P, type Floor, type Mode } from "./core"
import { Panel } from "./Panel"
import { Plan } from "./Plan"
import { FileMenu, FilesPage } from "./Files"
import { copyLink, currentLayout, edit, history, transact, ui, useLayouts, useUI } from "./store"
import { onPeople, rename, roomLink, startFrom, useSession } from "./sync"

const Plumbing = lazy(() => import("./Plumbing"))
const Electrical = lazy(() => import("./Electrical"))
const Preview = lazy(() => import("./Preview"))
const MODES: { value: Mode; label: string }[] = [
  { value: "furniture", label: "Furniture" }, { value: "electrical", label: "Lights & outlets" }, { value: "walls", label: "Walls" },
]

export function Welcome({ onContinue }: { onContinue: () => void }) {
  const [name, setName] = useState("")
  return <Dialog open>
    <DialogBackdrop className="backdrop" />
    <DialogContent className="dialog">
      <DialogTitle>What’s your name?</DialogTitle>
      <DialogDescription>Others in the plan will see this name. We’ll remember it in this browser.</DialogDescription>
      <form onSubmit={e => {
        e.preventDefault()
        if (!name.trim()) return
        rename(name)
        onContinue()
      }}>
        <Field className="field">
          <FieldLabel>Your name</FieldLabel>
          <Input autoFocus autoComplete="nickname" maxLength={40} value={name} onValueChange={setName} />
        </Field>
        <div className="row end"><Button type="submit" className="primary" disabled={!name.trim()}>Continue</Button></div>
      </form>
    </DialogContent>
  </Dialog>
}

export default function App() {
  const u = useUI(), all = useLayouts(), s = useSession()
  const layout = all.find(l => l.id === u.layoutId) || all[0]
  const [dialog, setDialog] = useState<null | "share">(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [canUndo, setCanUndo] = useState({ undo: false, redo: false })
  useEffect(() => {
    const on = () => setCanUndo({ undo: history.canUndo(), redo: history.canRedo() })
    history.on("stack-item-added", on); history.on("stack-item-popped", on); history.on("stack-cleared", on)
    return () => { history.off("stack-item-added", on); history.off("stack-item-popped", on); history.off("stack-cleared", on) }
  }, [])
  useEffect(() => onPeople(n => toast(`${n} joined`), () => {}), [])
  useEffect(() => { if (s.note) toast(s.note) }, [s.note])
  const [view, setView] = useState("Plan")
  const systemsView = view === "Electrical" || view === "Plumbing"
  const preview = view !== "Plan"
  if (u.page === "files" && preview) setView("Plan")
  useKeys(preview ? undefined : layout?.id)

  if (s.status !== "ready" || !layout) return <Waiting waiting={s.status === "waiting"} />
  const shared = <>
    <ShareDialog open={dialog === "share"} onClose={() => setDialog(null)} />
    <RenameDialog id={renaming} onClose={() => setRenaming(null)} />
    <ToastRegion>{item => <Toast className="toast"><ToastTitle />{item.description && <ToastDescription />}{item.action && <ToastAction />}</Toast>}</ToastRegion>
  </>
  const right = <>
    <a className="inspiration-link" href="./inspiration.html" target="_blank" rel="noopener" aria-label="Inspiration gallery (opens in new tab)" title="Inspiration gallery">
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <rect x="2" y="3" width="16" height="14" rx="3"/><circle cx="7" cy="8" r="1.5"/><path d="m3 15 4-3 2 1.5 4-5 5 5"/>
      </svg>
      <span>Inspiration</span>
    </a>
    <People />
    <Button className="primary" onClick={() => setDialog("share")}>Share</Button>
  </>
  if (u.page === "files") return <div className="app files-app">
    <header className="top">
      <Brand />
      <div className="spacer" />
      {right}
    </header>
    <FilesPage onRename={setRenaming} />
    {shared}
  </div>

  const floorItems = layout.items.filter(i => i.floor === u.floor), pts = layout.elec.filter(p => p.floor === u.floor)
  const L = level(u.floor, layout.walls)
  const issues = u.mode === "electrical"
    ? (P.darkRooms(L, pts) as string[]).length + (P.elecProblems(pts, floorItems) as Map<string, unknown>).size
    : (P.problems(L, floorItems) as Map<string, unknown>).size
  const selName = u.sel && (layout.items.find(i => i.id === u.sel!.id)?.name || layout.elec.find(p => p.id === u.sel!.id)?.name)
  const summary = `Layout "${layout.name}" · ${FLOORS.find(f => f.key === u.floor)?.name} · ${u.mode} · ${floorItems.length} items, ` +
    `${pts.filter(p => p.layer === "light").length} lights, ${pts.filter(p => p.layer === "outlet").length} outlets on this floor` +
    (issues ? ` · ${issues} need a look` : "") + (selName ? ` · selected: ${selName} (${u.sel!.id})` : "") +
    " · actions take the same arguments as window.planner; call help for a guide"

  return <div className={preview ? "app viewing" : "app"}>
    <header className="top">
      <button className="back" onClick={() => ui.set({ page: "files", sel: null, tool: "select" })} title="All files" aria-label="All files">
        <svg viewBox="0 0 26 26" aria-hidden="true"><rect width="26" height="26" rx="7" fill="currentColor" />
          <path d="M7 12.5 13 7.5l6 5V19H7z" fill="none" stroke="var(--paper)" strokeWidth="1.6" strokeLinejoin="round" /></svg>
      </button>
      <div className="title">
        <TitleInput id={layout.id} name={layout.name} />
        <FileMenu file={layout} inEditor onRename={() => setRenaming(layout.id)} />
      </div>
      {!systemsView && <>
      <select className="compact-floor" aria-label="Floor" value={u.floor} onChange={e => ui.set({ floor: e.target.value as Floor, sel: null })}>
        {FLOORS.map(f => <option key={f.key} value={f.key}>{f.name}</option>)}
      </select>
      <SegmentedControl aria-label="Floor" className="seg floors" value={u.floor} onValueChange={v => v && ui.set({ floor: v as Floor, sel: null })}>
        <SegmentedControlIndicator />
        {FLOORS.map(f => <SegmentedControlItem key={f.key} value={f.key}>{f.name}</SegmentedControlItem>)}
      </SegmentedControl>
      </>}
      <SegmentedControl aria-label="View" className="seg views" value={view} onValueChange={v => v && setView(v)}>
        <SegmentedControlIndicator />
        {["Plan", "3D", "Walk", "Electrical", "Plumbing"].map(v => <SegmentedControlItem key={v} value={v}>{v}</SegmentedControlItem>)}
      </SegmentedControl>
      {!preview && <SegmentedControl aria-label="Edit" className="seg" value={u.mode} onValueChange={v => v && ui.set({ mode: v as Mode, sel: null, tool: "select" })}>
        <SegmentedControlIndicator />
        {MODES.map(m => <SegmentedControlItem key={m.value} value={m.value}>{m.label}</SegmentedControlItem>)}
      </SegmentedControl>}
      <div className="spacer" />
      <div className="history">
        <Button aria-label="Undo" title="Undo (⌘Z)" disabled={!canUndo.undo} onClick={() => history.undo()}><Arrow /></Button>
        <Button aria-label="Redo" title="Redo (⇧⌘Z)" disabled={!canUndo.redo} onClick={() => history.redo()}><Arrow flip /></Button>
      </div>
      {right}
    </header>
    <main className="stage">
      {preview ? <Suspense fallback={<div className="waiting">Preparing your floor…</div>}>
        {view === "Plumbing" ? <Plumbing key={layout.id} layout={layout} onEdit={item => {
          ui.set({ mode: "furniture", floor: item.floor, tool: "select", sel: { type: "item", id: item.id } })
          setView("Plan")
        }} /> : view === "Electrical" ? <Electrical key={layout.id} layout={layout} onEdit={p => {
          ui.set({ mode: "electrical", floor: p.floor, tool: "select", sel: { type: "point", id: p.id } })
          setView("Plan")
        }} /> : <Preview key={layout.id + ":" + u.floor} layout={layout} floor={u.floor} walk={view === "Walk"} hide={u.hideFurniture} toggle={toggleFurniture} />}
      </Suspense> : <>
      <FloorPlanRoot className="plan-wrap" aria-label="Floor plan" value={summary}>
        <Plan layout={layout} />
      </FloorPlanRoot>
      {issues > 0 && <p className="chip" role="status">{issues === 1 ? "1 thing needs" : `${issues} things need`} a look on this floor</p>}
      <div className="zoom">
        <Button aria-pressed={u.hideFurniture} onClick={toggleFurniture}>{u.hideFurniture ? "Show items" : "Hide items"}</Button>
        <Button aria-label="Zoom in" onClick={() => dispatchEvent(new CustomEvent("plan-view", { detail: "in" }))}>+</Button>
        <Button aria-label="Zoom out" onClick={() => dispatchEvent(new CustomEvent("plan-view", { detail: "out" }))}>−</Button>
        <Button onClick={() => dispatchEvent(new CustomEvent("plan-view", { detail: "fit" }))}>Fit</Button>
      </div>
      </>}
    </main>
    {!preview && <aside className="panel" aria-label="Details"><Panel layout={layout} /></aside>}
    {shared}
  </div>
}

function Arrow({ flip }: { flip?: boolean }) {
  return <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" style={flip ? { transform: "scaleX(-1)" } : undefined}>
    <path d="M7.5 5 3.5 9l4 4M4 9h8a4.5 4.5 0 0 1 0 9h-2" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

function Waiting({ waiting }: { waiting: boolean }) {
  return <div className="waiting">
    {waiting ? <div className="card">
      <h2>Waiting for the plan</h2>
      <p>This plan lives on the computers of the people sharing it. It appears here as soon as one of them has it open.</p>
      <p className="muted">Ask them to open the planner, or start a plan of your own.</p>
      <div className="row"><Button onClick={() => startFrom("today")}>Start my own plan</Button></div>
    </div> : <p className="muted">Opening the plan…</p>}
  </div>
}

function People() {
  const { peers, me } = useSession()
  const list = [{ id: "me", name: `${me.name} (you)`, color: me.color }, ...peers]
  return <ul className="people" aria-label={`${peers.length + 1} here`}>
    {list.slice(0, 5).map(p => <li key={p.id} title={p.name} style={{ background: p.color }}>{p.name.split(/\s+/).map(w => [...w][0]).join("").slice(0, 2)}</li>)}
    {list.length > 5 && <li className="more">+{list.length - 5}</li>}
  </ul>
}

function Brand() {
  return <div className="brand">
    <svg viewBox="0 0 26 26" aria-hidden="true"><rect width="26" height="26" rx="7" fill="currentColor" />
      <path d="M7 12.5 13 7.5l6 5V19H7z" fill="none" stroke="var(--paper)" strokeWidth="1.6" strokeLinejoin="round" /></svg>
    <h1>House planner</h1>
  </div>
}

/** The file's name, editable in place like a doc title. */
function TitleInput({ id, name }: { id: string; name: string }) {
  const [v, setV] = useState(name)
  useEffect(() => setV(name), [name])
  const save = () => { if (v.trim() && v.trim() !== name) transact(() => edit.rename(id, v)); else setV(name) }
  return <Input className="title-input" aria-label="File name" value={v} onValueChange={setV} onBlur={save}
    onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setV(name); requestAnimationFrame(() => (e.target as HTMLInputElement).blur()) } }} />
}

function RenameDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const all = useLayouts(), L = all.find(l => l.id === id)
  const [name, setName] = useState("")
  useEffect(() => { if (L) setName(L.name) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = () => { if (L && name.trim()) transact(() => edit.rename(L.id, name)); onClose() }
  return <Dialog open={!!L} onOpenChange={o => { if (!o) onClose() }}>
    <DialogBackdrop className="backdrop" />
    <DialogContent className="dialog">
      <DialogTitle>Rename</DialogTitle>
      <DialogDescription>Everyone in the plan sees the new name.</DialogDescription>
      <form onSubmit={e => { e.preventDefault(); save() }}>
        <Field className="field"><FieldLabel>Name</FieldLabel><Input value={name} onValueChange={v => setName(v)} autoFocus /></Field>
        <div className="row end"><DialogClose>Cancel</DialogClose><Button type="submit" className="primary">Rename</Button></div>
      </form>
    </DialogContent>
  </Dialog>
}

function ShareDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useSession()
  const copy = async (text: string | Promise<string>, what: string) => {
    try { await navigator.clipboard.writeText(await text); toast(`${what} copied`) }
    catch { toast("Couldn't copy", { description: "Select the link and copy it yourself." }) }
  }
  return <Dialog open={open} onOpenChange={o => { if (!o) onClose() }}>
    <DialogBackdrop className="backdrop" />
    <DialogContent className="dialog wide">
      <DialogTitle>Plan together</DialogTitle>
      <DialogDescription>Anyone with this link sees all the plan's files and can change them with you, live. You'll see each other's pointers.</DialogDescription>
      <div className="linkrow">
        <Input readOnly value={roomLink()} aria-label="Room link" onFocus={e => e.currentTarget.select()} />
        <Button className="primary" onClick={() => copy(roomLink(), "Link")}>Copy link</Button>
      </div>
      <p className="hint">There's no server: the plan goes straight between your browsers and each of you keeps a copy. Changes reach the others while you're both online{s.peers.length ? ` (${s.peers.length} here now)` : ""}.</p>
      <Field className="field"><FieldLabel>Your name</FieldLabel>
        <Input maxLength={40} defaultValue={s.me.name} onBlur={e => rename(e.currentTarget.value)} onKeyDown={e => { if (e.key === "Enter") rename(e.currentTarget.value) }} />
      </Field>
      <hr />
      <h3>Send a copy instead</h3>
      <p className="hint">A link with every file inside it, for someone who'll look later. Their changes stay in their copy. To send one file, use ⋯ on that file.</p>
      <div className="row"><Button onClick={() => copy(copyLink(), "Copy link")}>Copy a link to a copy</Button></div>
      <hr />
      <h3>For AI agents</h3>
      <p className="hint">Agents can read and edit the plan through <code>window.planner</code> (try <code>planner.help()</code> in the console), the UI SDK agent bridge, or WebMCP in browsers that have it. Their edits sync to everyone and Undo takes them back. <a href="agents.md" target="_blank" rel="noreferrer">Guide for agents</a>.</p>
      <div className="row end"><DialogClose className="primary">Done</DialogClose></div>
    </DialogContent>
  </Dialog>
}

function useKeys(layoutId: string | undefined) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest("input, textarea, select, [contenteditable], [role=dialog], [role=menu], [role=listbox]")) return
      const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase()
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) history.redo(); else history.undo(); return }
      if (mod && k === "y") { e.preventDefault(); history.redo(); return }
      if (mod) return
      const u = ui.get(), L = currentLayout()
      if (k === "escape") { ui.set({ sel: null, tool: "select" }); return }
      if (!L || !layoutId || !u.sel) return
      const it = u.sel.type === "item" ? L.items.find(i => i.id === u.sel!.id) : undefined
      const pt = u.sel.type === "point" ? L.elec.find(p => p.id === u.sel!.id) : undefined
      const lv = level(u.floor, L.walls)
      if (k === "delete" || k === "backspace") {
        e.preventDefault()
        transact(() => {
          if (it && !it.locked) edit.delItem(L.id, it.id)
          if (pt) edit.delPoint(L.id, pt.id)
          if (u.sel!.type === "wall") edit.delWall(L.id, u.sel!.id)
          if (u.sel!.type === "door") { const d = lv.doors.find((d: { id: string; base?: boolean }) => d.id === u.sel!.id); if (d?.base) edit.removeDoor(L.id, d.id); else edit.delDoor(L.id, u.sel!.id) }
        })
        ui.set({ sel: null }); return
      }
      const step = e.shiftKey ? 12 : 1
      const dir: Record<string, [number, number]> = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }
      if (dir[k]) {
        e.preventDefault()
        if (it && !it.locked) transact(() => edit.setItem(L.id, { ...it, x: it.x + dir[k][0], y: it.y + dir[k][1] }))
        if (pt) transact(() => edit.setPoint(L.id, { ...pt, x: pt.x + dir[k][0], y: pt.y + dir[k][1] }))
        return
      }
      if (k === "r" && it && !it.locked) transact(() => edit.setItem(L.id, P.rotateItem(it)))
      if (k === "d" && (it || pt)) {
        const id = newId()
        transact(() => { if (it) edit.setItem(L.id, { ...it, id, x: it.x + 12, y: it.y + 12, locked: undefined }); if (pt) edit.setPoint(L.id, { ...pt, id, x: pt.x + 12 }) })
        ui.set({ sel: { type: u.sel.type, id } })
      }
    }
    addEventListener("keydown", on)
    return () => removeEventListener("keydown", on)
  }, [layoutId])
}


function toggleFurniture() {
  const { hideFurniture, sel } = ui.get()
  const it = sel?.type === "item" ? currentLayout()?.items.find(i => i.id === sel.id) : undefined
  ui.set({ hideFurniture: !hideFurniture, ...(!hideFurniture && it && isFurniture(it) ? { sel: null } : {}) })
}
