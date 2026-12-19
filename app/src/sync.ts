/* Rooms. The page address carries the room and the open file:
 * …/planner/#room=k3j9x2 is the plan's list of files, &file=<id> one of them
 * open. Everyone with the room link edits the same plan, live, peer to peer over WebRTC (Trystero
 * finds peers through public Nostr relays; the plan itself goes directly
 * between browsers, encrypted with the room id). Each browser keeps its own
 * copy in IndexedDB, so the plan is there offline and merges when people
 * meet again. Nothing is stored on a server: if nobody else with the room is
 * online, a newcomer waits, or uses a "copy" link instead (store.copyLink). */
import { useSyncExternalStore } from "react"
import { joinRoom } from "trystero"
import { IndexeddbPersistence } from "y-indexeddb"
import * as Y from "yjs"
import { doc, history as undo, importPlan, layouts, readCopyLink, REMOTE, seed, ui } from "./store"
import { TEMPLATES } from "./templates"
import type { Floor } from "./core"

export type Presence = {
  name: string; color: string; layoutId: string; floor: Floor | ""
  cursor: [number, number] | null; sel: string | null
}
export type Peer = Presence & { id: string }
type Status = "loading" | "waiting" | "ready"

const COLORS = ["#d9480f", "#1971c2", "#2b8a3e", "#ae3ec9", "#e8590c", "#0c8599", "#c2255c", "#5c940d"]
// Earlier versions saved a random nickname before anyone entered a name.
const legacyNickname = /^(Blue|Amber|Olive|Coral|Teal|Plum|Sage|Rust) (Fox|Heron|Otter|Wren|Lynx|Finch|Hare|Moth)$/

function myself() {
  try {
    const me = JSON.parse(localStorage.getItem("austin-planner:me") || "null")
    if (typeof me?.name === "string" && typeof me.color === "string") {
      const generated = !me.confirmed && legacyNickname.test(me.name)
      return { name: generated ? "" : me.name.trim(), color: me.color }
    }
  } catch { /* new */ }
  return { name: "", color: COLORS[Math.floor(Math.random() * COLORS.length)] }
}

type Session = { status: Status; roomId: string; peers: Peer[]; me: { name: string; color: string }; online: boolean; note: string }
let session: Session = { status: "loading", roomId: "", peers: [], me: myself(), online: false, note: "" }
const listeners = new Set<() => void>()
function setSession(p: Partial<Session>) { session = { ...session, ...p }; listeners.forEach(l => l()) }
export const getSession = () => session
export const useSession = () => useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l) } }, () => session)

const newRoomId = () => crypto.getRandomValues(new Uint32Array(3)).reduce((s, n) => s + n.toString(36), "").slice(0, 14)
export const roomLink = () => `${location.origin}${location.pathname}#room=${session.roomId}`
const mine = () => new Set<string>(JSON.parse(localStorage.getItem("austin-planner:rooms") || "[]"))
function claim(id: string) { localStorage.setItem("austin-planner:rooms", JSON.stringify([...mine(), id])) }

let sendPresence: (p: Presence, target?: string) => void = () => {}
let presence: Presence = { name: session.me.name, color: session.me.color, layoutId: "", floor: "", cursor: null, sel: null }
let pending: ReturnType<typeof setTimeout> | null = null
export function updatePresence(p: Partial<Presence>) {
  presence = { ...presence, ...p }
  if (pending) return
  pending = setTimeout(() => { pending = null; sendPresence(presence) }, 50)   // ~20 updates a second at most
}
export function rename(name: string) {
  const me = { ...session.me, name: name.trim().slice(0, 40) || session.me.name }
  localStorage.setItem("austin-planner:me", JSON.stringify({ ...me, confirmed: true }))
  setSession({ me })
  updatePresence({ name: me.name })
}
// others see which file you have open (none while you're on the list)
ui.subscribe(() => { const u = ui.get(); updatePresence({ layoutId: u.page === "file" ? u.layoutId : "", floor: u.floor, sel: u.sel?.id ?? null }) })

// ---------------------------------------------------------------- address
const here = () => { const u = ui.get(); return `#room=${session.roomId}` + (u.page === "file" && u.layoutId ? `&file=${u.layoutId}` : "") }
let shown = ""
/** Opening or leaving a file is a step the browser's Back button undoes. */
ui.subscribe(() => {
  if (session.status !== "ready") return
  const h = here()
  if (h !== shown && location.hash !== h) window.history.pushState(null, "", h)
  shown = h
})
/** Back, Forward, or a link pasted into this tab. */
export function followAddress() {
  const h = new URLSearchParams(location.hash.slice(1))
  if (h.get("room") !== session.roomId || h.has("template") || h.has("copy")) return location.reload()
  const file = h.get("file")
  shown = location.hash
  ui.set(file && layouts().some(l => l.id === file) ? { page: "file", layoutId: file, sel: null } : { page: "files", sel: null })
}

const bytes = (d: unknown) =>
  d instanceof Uint8Array ? d : d instanceof ArrayBuffer ? new Uint8Array(d)
    : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : null
function cleanPresence(v: unknown): Presence | null {
  const p = v as Presence
  if (!p || typeof p !== "object" || typeof p.name !== "string") return null
  const c = Array.isArray(p.cursor) && p.cursor.length === 2 && p.cursor.every(n => Number.isFinite(n)) ? p.cursor : null
  return {
    name: p.name.slice(0, 40), color: /^#[0-9a-f]{6}$/i.test(String(p.color)) ? p.color : "#868e96",
    layoutId: String(p.layoutId ?? "").slice(0, 60), floor: (["b", "f1", "f2"].includes(p.floor) ? p.floor : "") as Floor | "",
    cursor: c as [number, number] | null, sel: typeof p.sel === "string" ? p.sel.slice(0, 60) : null,
  }
}

function connect(roomId: string) {
  const room = joinRoom({ appId: "austin-st-planner", password: roomId }, roomId)
  const yjs = room.makeAction<Uint8Array>("yjs")
  const pres = room.makeAction<Presence>("presence")
  const peers = new Map<string, Peer>()
  const publish = () => setSession({ peers: [...peers.values()], online: peers.size > 0 })
  sendPresence = (p, target) => { void pres.send(p, target ? { target } : undefined) }

  yjs.onMessage(data => {
    const u = bytes(data)
    if (u) try { Y.applyUpdate(doc, u, REMOTE) } catch { /* not a Yjs update */ }
  })
  const heard = new Map<string, number>()
  setInterval(() => {
    sendPresence(presence)
    const now = Date.now()
    let gone = false
    for (const [id, t] of heard) if (now - t > 30000) { heard.delete(id); peers.delete(id); gone = true }
    if (gone) publish()
  }, 10000)
  pres.onMessage((data, { peerId }) => {
    const p = cleanPresence(data)
    if (!p) return
    heard.set(peerId, Date.now())
    const had = peers.has(peerId)
    peers.set(peerId, { ...p, id: peerId })
    publish()
    if (!had) joined?.(p.name)
  })
  room.onPeerJoin(({ peerId }) => {
    void yjs.send(Y.encodeStateAsUpdate(doc), { target: peerId })
    sendPresence(presence, peerId)
  })
  room.onPeerLeave(({ peerId }) => {
    const p = peers.get(peerId)
    peers.delete(peerId)
    publish()
    if (p) left?.(p.name)
  })
  doc.on("update", (u: Uint8Array, origin: unknown) => { if (origin !== REMOTE) void yjs.send(u) })
}

let joined: ((name: string) => void) | null = null, left: ((name: string) => void) | null = null
export function onPeople(j: (name: string) => void, l: (name: string) => void) { joined = j; left = l }

/** Open the room named in the address (or this browser's last one, or a new one). */
export async function start() {
  const hash = new URLSearchParams(location.hash.slice(1))
  let roomId = hash.get("room") || ""
  let copied: unknown = null
  const interiors = hash.get("collection") === "interiors"
  if (interiors) {
    try { copied = (await import("./interiors.json")).default }
    catch { setSession({ note: "Couldn’t load the ten designs. Reopen the collection when online." }) }
    roomId = ""
  } else if (hash.get("copy")) {
    try { copied = await readCopyLink(hash.get("copy")!) } catch { setSession({ note: "That copy link is damaged, so a fresh plan opened instead." }) }
    roomId = ""
  }
  const template = copied ? undefined : TEMPLATES.find(t => t.id === hash.get("template"))?.id
  if (template) roomId = ""
  if (!roomId || !/^[a-z0-9]{6,32}$/.test(roomId)) {
    const last = !copied && !template && localStorage.getItem("austin-planner:last-room")
    roomId = last || newRoomId()
    if (!last) claim(roomId)
  }
  localStorage.setItem("austin-planner:last-room", roomId)
  setSession({ roomId })

  const local = new IndexeddbPersistence(`austin-planner:${roomId}`, doc)
  await local.whenSynced
  connect(roomId)

  if (copied) {
    try {
      const first = importPlan(copied)
      undo.clear()
      ui.set({ layoutId: first, page: interiors ? "files" : "file" })
      setSession({ note: interiors ? "These ten designs are your own editable copies." : "This is your own copy of the plan someone sent. Share it to work on it together." })
    } catch { seed() }
  }
  if (!layouts().length) {
    if (template) { seed(template); ui.set({ layoutId: layouts()[0].id, page: "file" }) }
    else if (mine().has(roomId)) seed()
    else {
      setSession({ status: "waiting" })   // someone else's room: wait for them rather than start a second plan
      await new Promise<void>(resolve => {
        const check = () => { if (layouts().length) { doc.off("update", check); resolve() } }
        doc.on("update", check)
      })
    }
  }
  const file = hash.get("file")
  if (file && layouts().some(l => l.id === file)) ui.set({ layoutId: file, page: "file" })
  if (!layouts().some(l => l.id === ui.get().layoutId)) ui.set({ layoutId: layouts()[0].id })
  shown = here()
  window.history.replaceState(null, "", shown)
  setSession({ status: "ready" })
}
/** Start a new plan of your own from a template, in a new room. */
export function startFrom(templateId: string) {
  location.hash = `template=${templateId}`   // followAddress reloads into the new room
}
