/* The plan's files, like a folder of docs: every option for the house is a
 * file. The list is where you start one (from a template), open one, rename,
 * copy or delete. Everyone with the plan's link sees the same files. */
import { useEffect, useRef, useState } from "react"
import { Button } from "@ui-sdk/react/button"
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@ui-sdk/react/menu"
import { toast } from "@ui-sdk/react/toast"
import { bounds, level, P, type Floor, type Item, type Layout, type Rect } from "./core"
import { glyph } from "./glyphs"
import {
  addLayout, copyLink, edit, exportPlan, history, importPlan, layouts, resetLayout, transact, ui, uniqueName, useLayouts,
} from "./store"
import { useSession } from "./sync"
import { TEMPLATES } from "./templates"

/** A small drawing of one floor of a file. */
export function Thumb({ data, floor = "f1" }: { data: Pick<Layout, "items" | "walls">; floor?: Floor }) {
  const L = level(floor, data.walls), b = bounds(L)
  return <svg className="thumb" viewBox={`${b.x - 6} ${b.y - 6} ${b.w + 12} ${b.h + 12}`} aria-hidden="true">
    {L.blocks.map((r: Rect, i: number) => <rect key={"b" + i} className="wall" x={r.x} y={r.y} width={r.w} height={r.h} />)}
    {L.rooms.map((r: Rect, i: number) => <rect key={"r" + i} className="room" x={r.x} y={r.y} width={r.w} height={r.h} />)}
    {L.doors.map((r: Rect, i: number) => <rect key={"d" + i} className="room" x={r.x} y={r.y} width={r.w} height={r.h} />)}
    {(P.walls(L, floor) as (Rect & { id: string })[]).filter(w => P.isRemoved(floor, L.removed, w)).map(w =>
      <rect key={w.id} className="room" x={w.x} y={w.y} width={w.w} height={w.h} />)}
    {data.items.filter(i => i.floor === floor).map((it: Item) => {
      const f = P.footprint(it)
      return <g key={it.id} className={`item${it.soft ? " soft" : ""}`}>
        <g className="body" transform={`translate(${f.x + f.w / 2} ${f.y + f.h / 2}) rotate(${it.rot})`} dangerouslySetInnerHTML={{ __html: glyph(it.kind, it.w, it.d) }} />
      </g>
    })}
  </svg>
}

// ---------------------------------------------------------------- actions
export const openFile = (id: string) => ui.set({ page: "file", layoutId: id, sel: null })

export function newFile(templateId: string) {
  const t = TEMPLATES.find(x => x.id === templateId)!
  let id = ""
  transact(() => { id = addLayout(uniqueName(t.name), t.build()) })
  openFile(id)
}
function duplicate(L: Layout) {
  let id = ""
  transact(() => { id = addLayout(uniqueName(`Copy of ${L.name}`), L) })
  toast(`Made “${layouts().find(l => l.id === id)?.name}”`, { action: { label: "Open", onAction: () => openFile(id) } })
}
function remove(L: Layout) {
  if (layouts().length < 2) return toast("This is the only file", { description: "A plan keeps at least one. Make another before deleting this one." })
  transact(() => edit.delLayout(L.id))
  if (ui.get().layoutId === L.id) ui.set({ page: "files" })
  toast(`Deleted “${L.name}”`, { action: { label: "Undo", onAction: () => history.undo() } })
}
function download(data: unknown, name: string) {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }))
  a.download = name.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() + ".json"
  a.click(); URL.revokeObjectURL(a.href)
}
async function sendCopy(L: Layout) {
  try {
    await navigator.clipboard.writeText(await copyLink(L.id))
    toast("Copy link copied", { description: `Whoever opens it gets their own copy of “${L.name}” to change.` })
  } catch { toast("Couldn't copy the link") }
}

/** The ⋯ menu for one file, on its card and in the editor. */
export function FileMenu({ file, onRename, inEditor }: { file: Layout; onRename: () => void; inEditor?: boolean }) {
  function run(v: string) {
    if (v === "open") openFile(file.id)
    if (v === "rename") onRename()
    if (v === "copy") duplicate(file)
    if (v === "send") void sendCopy(file)
    if (v === "download") download(exportPlan(file.id), file.name)
    if (v === "reset") {
      transact(() => resetLayout(file.id))
      toast(`“${file.name}” is back to the house as it is today`, { action: { label: "Undo", onAction: () => history.undo() } })
    }
    if (v === "delete") remove(file)
  }
  return <Menu onAction={v => run(String(v))}>
    <MenuTrigger className="icon-btn" aria-label={`Actions for ${file.name}`} onClick={e => e.stopPropagation()}>⋯</MenuTrigger>
    <MenuContent className="menu">
      {!inEditor && <MenuItem value="open">Open</MenuItem>}
      <MenuItem value="rename">Rename…</MenuItem>
      <MenuItem value="copy">Make a copy</MenuItem>
      <MenuItem value="send">Copy a link anyone can copy from</MenuItem>
      <MenuItem value="download">Download</MenuItem>
      {inEditor && <MenuItem value="reset">Reset to the house today</MenuItem>}
      <MenuSeparator />
      <MenuItem value="delete" className="danger">Delete</MenuItem>
    </MenuContent>
  </Menu>
}

// ---------------------------------------------------------------- the list
const ago = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" })
function edited(t?: number) {
  if (!t) return ""
  const s = (Date.now() - t) / 1000
  if (s < 60) return "Edited just now"
  if (s < 3600) return `Edited ${ago.format(-Math.round(s / 60), "minute")}`
  if (s < 86400) return `Edited ${ago.format(-Math.round(s / 3600), "hour")}`
  return `Edited ${new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: s > 300 * 86400 ? "numeric" : undefined })}`
}

export function FilesPage({ onRename }: { onRename: (id: string) => void }) {
  const all = useLayouts(), { peers } = useSession()
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 30000); return () => clearInterval(t) }, [])
  const [templates] = useState(() => TEMPLATES.map(t => ({ ...t, data: t.build() })))
  const fileInput = useRef<HTMLInputElement>(null)
  const files = [...all].sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0))

  return <main className="files">
    <section className="new-strip" aria-labelledby="new-h">
      <div className="inner">
        <h2 id="new-h">Start a new file</h2>
        <ul className="tpl">
          {templates.map(t => <li key={t.id}>
            <button className="tpl-card" onClick={() => newFile(t.id)} title={t.about}>
              <span className="tpl-thumb"><Thumb data={t.data} /></span>
              <span className="tpl-name">{t.name}</span>
            </button>
          </li>)}
        </ul>
      </div>
    </section>
    <section className="inner" aria-labelledby="files-h">
      <header className="files-head">
        <h2 id="files-h">Files</h2>
        <div className="spacer" />
        <Button onClick={() => fileInput.current?.click()}>Open from computer</Button>
        <Button onClick={() => download(exportPlan(), "austin-st-plan")}>Download all</Button>
      </header>
      <ul className="file-grid">
        {files.map(f => {
          const here = peers.filter(p => p.layoutId === f.id)
          return <li key={f.id} className="file">
            <button className="file-open" onClick={() => openFile(f.id)} aria-label={`Open ${f.name}`}>
              <span className="file-thumb"><Thumb data={f} floor="f1" /><Thumb data={f} floor="f2" /></span>
            </button>
            <div className="file-meta">
              <div className="file-text">
                <h3 title={f.name}>{f.name}</h3>
                <p className="muted">{edited(f.updated)}</p>
              </div>
              {here.length > 0 && <ul className="people small" aria-label={`${here.length} in this file`}>
                {here.slice(0, 3).map(p => <li key={p.id} title={p.name} style={{ background: p.color }}>{p.name.split(/\s+/).map(w => [...w][0]).join("").slice(0, 2)}</li>)}
              </ul>}
              <FileMenu file={f} onRename={() => onRename(f.id)} />
            </div>
          </li>
        })}
      </ul>
    </section>
    <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={async e => {
      const f = e.target.files?.[0]; e.target.value = ""
      if (!f) return
      try { importPlan(JSON.parse(await f.text())); toast("Added the files from it") }
      catch (err) { toast("Couldn't open that file", { description: (err as Error).message }) }
    }} />
  </main>
}
