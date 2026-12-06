/* The UI SDK agent bridge. An agent (your own, or a browser's built-in one
 * through WebMCP) reads every UI SDK control on the page with snapshot() and
 * uses them with act(): the floor and layout pickers, the inspector fields,
 * and the "Floor plan" component below, whose actions are the planner API
 * (api.ts). Its value is a short summary of what's on screen. */
import { definePrimitive } from "@ui-sdk/core"
import { createAgent, registerTools } from "@ui-sdk/react/agent"
import { createParts } from "@ui-sdk/react/primitive"
import { planner } from "./api"

export const agent = createAgent()
registerTools(agent, { allow: step => !step.confirm })
;(window as unknown as { uiAgent: typeof agent }).uiAgent = agent

const ACTIONS = [
  "addItem", "moveItem", "updateItem", "rotateItem", "removeItem",
  "addPoint", "updatePoint", "removePoint",
  "removeWall", "restoreWall", "addWall", "removeAddedWall",
  "templates", "compare", "showFiles", "useLayout", "newLayout", "renameLayout", "deleteLayout", "resetLayout",
  "setFloor", "setMode", "select", "undo", "redo",
  "state", "rooms", "catalog", "check", "help",
] as const

type Options = { value?: string }
const floorPlan = definePrimitive({
  name: "floor-plan",
  options: { value: "string" },
  controlled: ["value"],
  state: (o: Options) => ({ value: o.value ?? "" }),
  sync: (o: Options) => (o.value === undefined ? {} : { value: o.value }),
  api: () => Object.fromEntries(ACTIONS.map(a => [a, (...args: unknown[]) => (planner[a] as (...x: unknown[]) => unknown)(...args)])),
  slots: slot => ({ root: slot({ attrs: () => ({ role: "group" }) }) }),
  agent: { actions: [...ACTIONS] },
})

export const { Root: FloorPlanRoot } = createParts(floorPlan, { root: "div" })
