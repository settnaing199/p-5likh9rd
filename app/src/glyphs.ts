/* Plan symbols as SVG markup, from the original planner. Inputs are numbers
 * and known keys only (cleaned in core.ts), never text from the plan. */
export function glyph(kind: string, w: number, d: number): string {
  const X = -w / 2, Y = -d / 2, R = (x: number, y: number, ww: number, hh: number, rx = 0, c = "") =>
    `<rect class="${c}" x="${x}" y="${y}" width="${ww}" height="${hh}" rx="${rx}"/>`;
  const base = R(X, Y, w, d, kind === "tub" ? 4 : 1, "base");
  const L = (x1: number, y1: number, x2: number, y2: number) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  const C = (cx: number, cy: number, r: number) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
  const E = (cx: number, cy: number, rx: number, ry: number) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;
  switch (kind) {
    case "bed": {
      const n = w > 45 ? 2 : 1, pw = (w - 6 - (n - 1) * 3) / n;
      let s = base;
      for (let i = 0; i < n; i++) s += R(X + 3 + i * (pw + 3), Y + 3, pw, Math.min(14, d * .18), 3);
      return s + L(X, Y + d * .3, X + w, Y + d * .3);
    }
    case "sofa": {
      const a = Math.min(7, w * .15), bk = Math.min(9, d * .26);
      return base + R(X, Y, w, bk, 1) + R(X, Y, a, d, 1) + R(X + w - a, Y, a, d, 1);
    }
    case "tv": return base + R(-w*.4,-d*.18,w*.8,d*.1) + R(-w*.3,d*.24,w*.6,d*.14)
    case "coffee": return base + R(X+2,Y+1,w*.34,d*.72,1) + C(w*.22,0,2)
    case "shoebench": return base + L(X,Y+d*.75,-X,Y+d*.75)
    case "sidechair":
    case "chair": return base + R(X, Y, w, Math.min(4, d * .2));
    case "toilet": {
      const t = Math.min(9, d * .32);
      return base.replace('class="base"', 'class="base fill0"') + R(X, Y, w, t, 1) +
        E(0, Y + t + (d - t) / 2, w * .4, (d - t) / 2 - 1);
    }
    case "sink": return base + E(0, Y + d * .55, Math.min(w * .3, 9), Math.min(d * .3, 7));
    case "tub": return base + R(X + 3, Y + 3, w - 6, d - 6, Math.min(w, d) * .35) + C(0, Y + d - 8, 1.2);
    case "shower": return base + L(X, Y, X + w, Y + d) + L(X + w, Y, X, Y + d) + C(0, 0, 2);
    case "freetub": return R(X, Y, w, d, d * .45, "base") + R(X + 3, Y + 3, w - 6, d - 6, (d - 6) * .45) + C(0, Y + d - 8, 1.2);
    case "neo": {   // corner shower: back-left corner, angled glass across the front-right
      const k = Math.min(w, d) * .35;
      return `<path class="base" d="M${X} ${Y}H${X + w}V${Y + d - k}L${X + w - k} ${Y + d}H${X}Z"/>` +
        L(X, Y, X + w - k / 2, Y + d - k / 2) + C(X + w * .4, Y + d * .4, 2);
    }
    case "walkin": {   // open walk-in: glass panel along part of the front, open entry
      return base + C(-w * .25, 0, 2) +
        `<rect x="${X + w * .45}" y="${Y + d - 1.5}" width="${w * .55}" height="1.5"/>`;
    }
    case "fridge": return base + L(X, Y + d - 3, X + w, Y + d - 3);
    case "range": {
      const rx = w / 4, ry = d / 4, r = Math.min(w, d) * .14;
      return base + C(-rx, -ry, r) + C(rx, -ry, r) + C(-rx, ry, r) + C(rx, ry, r);
    }
    case "washer": return base + C(0, 2, Math.min(w, d) * .32);
    case "stool":
    case "round": return E(0, 0, w / 2, d / 2).replace("<ellipse", '<ellipse class="base"');
    case "dishwasher": return base + L(X, -Y-4, -X, -Y-4) + C(X+4, -Y-2, 1)
    case "microwave": return base + R(X+2, -Y-6, w-4, 4, 1)
    case "drawers":
    case "cabinet": return base + L(X, Y + d - 2, X + w, Y + d - 2);
    case "desk": return base + R(-w * .18, Y + d * .62, w * .36, d * .3, 2);
    case "radiator": {
      let s = base; const n = Math.max(2, Math.floor(w / 3));
      for (let i = 1; i < n; i++) s += L(X + i * w / n, Y, X + i * w / n, Y + d);
      return s;
    }
    case "stairs": {
      let s = base; const n = Math.round(d / 8.4);
      for (let i = 1; i < n; i++) s += L(X, Y + i * d / n, X + w, Y + i * d / n);
      return s + L(0, Y + d - 6, 0, Y + 8) + `<path d="M${-3} ${Y + 14} L0 ${Y + 8} L3 ${Y + 14}"/>`;
    }
    default: return base;
  }
}

export const ECOL: Record<string, string> = { seen: "#2f8a57", have: "#2f8a57", fix: "#c8312b", replace: "#c8312b", verify: "#b8860b",
  add: "#e0761a", switch: "#5d6470", newswitch: "#e0761a" };
/* A marker in screen pixels around (0, 0): outlet face, bulb with rays, or a
 * switch plate; "+" for suggested new, "?" for check-it. */
export function marker(p: { k: string; f: string; layer: string }): string {
  const c = ECOL[p.k] || "#80848b", sw = p.f === "switch";
  let g = sw ? `<rect class="ring" x="-9" y="-12" width="18" height="24" rx="6"/><rect class="dot" x="-6.5" y="-9.5" width="13" height="19" rx="4" fill="${c}"/>`
             : `<circle class="ring" r="12.5"/><circle class="dot" r="9" fill="${c}"/>`;
  if (p.k === "verify" && !sw) return g + `<text y="4" font-size="12" font-weight="700" fill="#fff" text-anchor="middle">?</text>`;
  if (sw) return g + `<rect x="-2" y="-5" width="4" height="10" rx="2" fill="#fff"/><circle cy="-2.2" r="1.6" fill="${c}"/>`;
  if (p.layer === "outlet") return g + (p.k === "add" ? `<path d="M-4.5 0H4.5M0 -4.5V4.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`
    : `<rect x="-4" y="-4.2" width="2" height="5" rx="1" fill="#fff"/><rect x="2" y="-4.2" width="2" height="5" rx="1" fill="#fff"/><circle cy="3.6" r="1.4" fill="#fff"/>`);
  g += `<circle r="3.4" fill="#fff"/>`;
  for (let a = 0; a < 8; a++) { const x = Math.cos(a * Math.PI / 4), y = Math.sin(a * Math.PI / 4);
    g += `<line x1="${(x * 5.2).toFixed(2)}" y1="${(y * 5.2).toFixed(2)}" x2="${(x * 6.8).toFixed(2)}" y2="${(y * 6.8).toFixed(2)}" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>`; }
  return p.k === "add" ? g + `<path d="M-1.8 0H1.8M0 -1.8V1.8" stroke="${c}" stroke-width="1.4"/>` : g;
}

/* Line icons for the kinds of light and outlet, drawn in a 24×24 box around
 * (12, 12). Used where you pick what to add; the plan's dots show status. */
const TYPE_ICON: Record<string, string> = {
  flush: `<circle cx="12" cy="12" r="7"/><path d="M7 7l10 10M17 7 7 17"/>`,
  fan: `<circle cx="12" cy="12" r="1.8"/><path d="M12 10.2C11 6.5 12.5 4.5 15 4.8c1 2.4-.6 4.3-3 5.4M13.6 12.9c3.5 1.4 4 3.9 2.4 5.6-2.5-.2-3.6-2.6-3.2-5.1M10.4 12.9c-3 2.2-5.4 1.6-6.1-.6 1.4-2.1 4-2 6.1-.5"/>`,
  pendant: `<path d="M12 3v6M6.5 15a5.5 5.5 0 0 1 11 0z"/><path d="M10.5 17.5a1.5 1.5 0 0 0 3 0"/>`,
  chandelier: `<path d="M12 3v5M5 12c0 3 3.5 4 7 4s7-1 7-4M12 8v8"/><circle cx="5" cy="10" r="1.8"/><circle cx="12" cy="18.5" r="1.8"/><circle cx="19" cy="10" r="1.8"/>`,
  recessed: `<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3.5"/>`,
  sconce: `<path d="M5 5v14M5 8h3M8 6.5h4.5a4.5 4.5 0 0 1 4.5 4.5v0a4.5 4.5 0 0 1-4.5 4.5H8z"/>`,
  strip: `<rect x="3.5" y="7" width="17" height="3.5" rx="1"/><path d="M7 13.5l-1 3M12 13.5v3.5M17 13.5l1 3"/>`,
  exhaust: `<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M12 8a4 4 0 1 1-4 4M12 8v4"/>`,
  exterior: `<path d="M12 3v2M8 7h8l-1 9H9zM7.5 7 12 5l4.5 2M10 19h4"/>`,
  flood: `<path d="M12 20v-6M12 14 6.5 9M12 14l5.5-5"/><rect x="3" y="5.5" width="6" height="4" rx="1" transform="rotate(-35 6 7.5)"/><rect x="15" y="5.5" width="6" height="4" rx="1" transform="rotate(35 18 7.5)"/>`,
  panel: `<rect x="4" y="4" width="16" height="16" rx="1.5"/><rect x="7.5" y="7.5" width="9" height="9" rx=".8"/>`,
  bulb: `<path d="M9 15.5a5 5 0 1 1 6 0V17H9zM10 20h4M12 3v-1"/>`,
  switch: `<rect x="7" y="3.5" width="10" height="17" rx="2.5"/><rect x="10" y="7" width="4" height="10" rx="1.2"/><path d="M10.5 9.5h3"/>`,
  duplex: `<rect x="5" y="3.5" width="14" height="17" rx="3"/><path d="M10 7.5v2.5M14 7.5v2.5M10 14v2.5M14 14v2.5"/>`,
  gfci: `<rect x="5" y="3.5" width="14" height="17" rx="3"/><path d="M10 6.5v2.2M14 6.5v2.2M10 15.3v2.2M14 15.3v2.2"/><rect x="8.5" y="10.6" width="7" height="2.8" rx=".8"/>`,
  amp20: `<rect x="5" y="3.5" width="14" height="17" rx="3"/><path d="M10 8v3M14 8v3M14 9.5h-1.6"/><circle cx="12" cy="15.5" r="1.3"/>`,
  outdoor: `<rect x="5" y="6" width="14" height="14.5" rx="3"/><path d="M10 10.5v2.5M14 10.5v2.5M5.5 6.5C7 3.5 17 3.5 18.5 6.5"/><circle cx="12" cy="16.5" r="1.2"/>`,
  usb: `<path d="M12 20V5M9.5 7.5 12 4.5l2.5 3M12 15l-4-3V9.5M12 13l4-2.5V8.5"/><circle cx="8" cy="9" r="1.2"/><rect x="14.8" y="7" width="2.4" height="2.4"/><circle cx="12" cy="19.5" r="1.6"/>`,
}
export const typeIcon = (f: string) => TYPE_ICON[f] ?? TYPE_ICON.flush   // "ceiling" is an old name for flush

