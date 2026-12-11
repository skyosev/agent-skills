// layout.mjs — place the modules on their grid cells and route the arrows of the map.
//
// Adapted from NW.layoutFlow in the html-plan runtime (anthropics/claude-plugins-community, commit 163301d),
// Apache License 2.0, see LICENSE in this folder. Changes from the original:
//   - cells, groups and labels come from the fact model instead of the doc-flow text;
//   - a seam with several ends becomes one route per (from, to) pair; every route keeps the seam id, and only one
//     route carries the label (layout.labelPair picks which);
//   - one geometry (box size, gaps) is computed from every edge of every pass, so the seam routes of both views,
//     the import routes and the dashed hop routes all sit on the same boxes and no box moves between views;
//   - group frames come from their members' cells and leave room for the group label between frames;
//   - the hints gapX, gapY and nodeW of the model override the computed sizes.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const STATUS_MARK = { new: '+', changed: '~', kept: '·', removed: '−', outside: '' };
const wrapAt = 18;
const soft = (w) => w.length > wrapAt ? w.replace(/([a-z0-9])([A-Z])/g, '$1​$2').replace(/([._/:-])(?=\w)/g, '$1​').split('​').map((t, i) => ({ t, sp: i === 0 })) : [{ t: w, sp: true }];
const wrap = (s) => { const out = []; String(s).split('\n').forEach((para) => { let cur = ''; para.split(/\s+/).filter(Boolean).flatMap(soft).forEach(({ t, sp }) => { const join = cur ? cur + (sp ? ' ' : '') + t : t; if (join.length > wrapAt && cur) { out.push(cur); cur = t; } else cur = join; }); if (cur) out.push(cur); }); return out.length ? out : ['']; };
const SUB_MAX = 44;   // two lines of a box's second line; the panel shows the rest
const wrapSub = (t) => { t = String(t || ''); if (t.length > SUB_MAX) t = t.slice(0, SUB_MAX - 1).trimEnd() + '…'; if (t.length <= 24) return t ? [t] : []; const mid = Math.round(t.length / 2); let at = -1; for (let d = 0; d < mid; d++) { if (/[\s/·,]/.test(t[mid - d])) { at = mid - d; break; } if (/[\s/·,]/.test(t[mid + d])) { at = mid + d; break; } } return at > 0 ? [t.slice(0, at + (t[at] === ' ' ? 0 : 1)).trim(), t.slice(at + 1).trim()] : [t]; };
const splitLbl = (t, max = 22) => { t = String(t || ''); if (t.length > 2 * max) t = t.slice(0, 2 * max - 1) + '…'; if (t.length <= max) return t ? [t] : []; const mid = Math.round(t.length / 2); let at = -1; for (let d = 0; d < mid; d++) { if (t[mid - d] === ' ') { at = mid - d; break; } if (t[mid + d] === ' ') { at = mid + d; break; } } return at > 0 ? [t.slice(0, at), t.slice(at + 1)] : [t]; };
const sizeLabel = (e) => { e.lines = splitLbl(e.label); e.tw = e.lines.length ? Math.max(24, Math.max(...e.lines.map((l) => l.length)) * 6.4 + 12) : 0; e.th = e.lines.length > 1 ? 30 : 18; return e; };

/** The box's second line: its package, its first place, or the gap. */
function subLabel(m) {
  if (m.package) return m.package;
  const w = (m.where || [])[0];
  if (!w) return 'not decided by the document';
  if (w.at) return w.at.replace(/:.*$/, '');
  if (w.proposed) return w.proposed + ' (proposed)';
  return w.note;
}

/** Edges of all seams, one per (from, to) pair; only the pair that layout.labelPair names (else the first) has a label. */
function seamEdges(model) {
  const pick = model.layout?.labelPair || {};
  return (model.seams || []).flatMap((s) => {
    const pairs = s.from.flatMap((a) => s.to.map((b) => [a, b]));
    const labelled = clamp(pick[s.id] ?? 0, 0, pairs.length - 1);
    return pairs.map(([a, b], i) => sizeLabel({ seam: s.id, from: a, to: b, label: i === labelled ? s.label : '' }));
  });
}

export function layoutMap(model) {
  const modules = model.modules;
  const withMark = (m) => { const lines = wrap(m.name); if (STATUS_MARK[m.status]) lines[0] = STATUS_MARK[m.status] + ' ' + lines[0]; return lines; };   // the mark never sits on a line alone
  const nodes = Object.fromEntries(modules.map((m) => [m.id, { id: m.id, lines: withMark(m), subLines: wrapSub(subLabel(m)) }]));
  const seamE = seamEdges(model);
  const importE = modules.flatMap((m) => (m.imports || []).map((i) => sizeLabel({ from: m.id, to: i.module, label: '' })));
  const hopE = [];
  for (const view of ['after', 'today']) (model.case?.[view] || []).forEach((h, i) => { if (!h.seam && h.kind !== 'local') hopE.push(sizeLabel({ hop: view + ':' + i, from: h.from, to: h.to, label: h.action })); });

  // one geometry for every pass
  const maxLines = Math.max(...Object.values(nodes).map((n) => n.lines.length + n.subLines.length * 0.85));
  const longest = Math.max(...Object.values(nodes).flatMap((n) => [...n.lines.map((l) => l.length * 7.3), ...n.subLines.map((l) => l.length * 6.5)]));
  const maxLbl = Math.max(0, ...seamE.map((e) => e.tw ? e.tw + 4 : 0));
  const hasGroups = (model.groups || []).length > 0;
  const L = model.layout || {};
  const NWID = L.nodeW || clamp(Math.ceil(longest + 30), 120, 240), NH = Math.max(50, Math.ceil(20 + maxLines * 16));
  const GX = L.gapX || clamp(Math.ceil(maxLbl + 22), hasGroups ? 64 : 56, 110);
  const GY = L.gapY || Math.max(seamE.some((e) => e.th > 18) ? 62 : 54, hasGroups ? 72 : 44);
  const PAD = 28, FRAME_X = 14, FRAME_TOP = 24, FRAME_BOTTOM = 14;

  const boxes = {}; let W = 0, H = 0;
  for (const m of modules) { const x = PAD + m.col * (NWID + GX), y = PAD + FRAME_TOP + m.row * (NH + GY); boxes[m.id] = { id: m.id, x, y, w: NWID, h: NH, cx: x + NWID / 2, cy: y + NH / 2, c: m.col, r: m.row }; W = Math.max(W, x + NWID + PAD); H = Math.max(H, y + NH + PAD); }
  const groups = (model.groups || []).map((g) => { const bs = modules.filter((m) => m.group === g.id).map((m) => boxes[m.id]); const x0 = Math.min(...bs.map((b) => b.x)) - FRAME_X, y0 = Math.min(...bs.map((b) => b.y)) - FRAME_TOP, x1 = Math.max(...bs.map((b) => b.x + b.w)) + FRAME_X, y1 = Math.max(...bs.map((b) => b.y + b.h)) + FRAME_BOTTOM; W = Math.max(W, x1 + 8); H = Math.max(H, y1 + 8); return { id: g.id, label: g.label, x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; });
  const groupLabels = groups.map((g) => { const w = g.label.length * 7.6 + 8; return { x: g.x + 6 + w / 2, y: g.y + 11, w, h: 16 }; });   // uppercase, letter-spaced

  const occupied = (x, y, skip) => Object.values(boxes).some((b) => !skip.includes(b.id) && x > b.x - 4 && x < b.x + b.w + 4 && y > b.y - 4 && y < b.y + b.h + 4);
  const segClear = (x1, y1, x2, y2, skip) => { const steps = 24; for (let i = 1; i < steps; i++) { const t = i / steps; if (occupied(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, skip)) return false; } return true; };

  /** One routing pass: the edges share ports and lanes, and their labels avoid each other. */
  function route(edges, avoid = []) {
    const lane = {}; const laneOff = (key) => { lane[key] = (lane[key] || 0) + 1; const k = lane[key] - 1; return k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 8; };
    const plans = edges.map((e) => {
      const a = boxes[e.from], b = boxes[e.to]; if (!a || !b || a === b) return null;
      const skip = [a.id, b.id]; const dx = b.cx - a.cx, dy = b.cy - a.cy;
      const sameRow = Math.abs(dy) < 2, sameCol = Math.abs(dx) < 2;
      let orient;
      if (sameRow) orient = 'h'; else if (sameCol) orient = 'v';
      else {
        const hFirstClear = segClear(dx > 0 ? a.x + a.w : a.x, a.cy, dx > 0 ? b.x - GX / 2 : b.x + b.w + GX / 2, a.cy, skip) && segClear(dx > 0 ? b.x - GX / 2 : b.x + b.w + GX / 2, b.cy, dx > 0 ? b.x : b.x + b.w, b.cy, skip);
        const vFirstClear = segClear(a.cx, dy > 0 ? a.y + a.h : a.y, a.cx, dy > 0 ? b.y - GY / 2 : b.y + b.h + GY / 2, skip) && segClear(b.cx, dy > 0 ? b.y - GY / 2 : b.y + b.h + GY / 2, b.cx, dy > 0 ? b.y : b.y + b.h, skip);
        const cols = Math.abs(dx) / (NWID + GX), rws = Math.abs(dy) / (NH + GY);
        const preferH = Math.abs(cols - rws) < 0.2 ? false : cols > rws;
        orient = preferH ? (hFirstClear ? 'h' : vFirstClear ? 'v' : 'h') : (vFirstClear ? 'v' : hFirstClear ? 'h' : 'v');
      }
      const sideA = orient === 'h' ? (dx >= 0 ? 'r' : 'l') : (dy >= 0 ? 'b' : 't');
      const sideB = orient === 'h' ? (dx >= 0 ? 'l' : 'r') : (dy >= 0 ? 't' : 'b');
      return { e, a, b, skip, dx, dy, sameRow, sameCol, orient, sideA, sideB };
    }).filter(Boolean);
    const portList = {}; plans.forEach((p) => { (portList[p.a.id + p.sideA] ||= []).push([p, 'A']); (portList[p.b.id + p.sideB] ||= []).push([p, 'B']); });
    Object.values(portList).forEach((list) => {
      const side = list[0][1] === 'A' ? list[0][0].sideA : list[0][0].sideB; const horizSide = side === 't' || side === 'b';
      list.sort((u, v) => { const ou = u[1] === 'A' ? u[0].b : u[0].a, ov = v[1] === 'A' ? v[0].b : v[0].a; return horizSide ? ou.cx - ov.cx : ou.cy - ov.cy; });
      const n = list.length; list.forEach(([p, end], i) => { const off = (i - (n - 1) / 2) * (horizSide ? Math.min(22, (NWID - 30) / Math.max(1, n - 1)) : Math.min(14, (NH - 16) / Math.max(1, n - 1))); p['off' + end] = n > 1 ? off : 0; });
    });
    const port = (bx, side, off) => side === 'r' ? [bx.x + bx.w, bx.cy + off] : side === 'l' ? [bx.x, bx.cy + off] : side === 'b' ? [bx.cx + off, bx.y + bx.h] : [bx.cx + off, bx.y];
    const routes = plans.map((p) => {
      const { e, a, b, skip, dx, dy, sameRow, sameCol, orient } = p;
      if (sameRow || sameCol) { const o = ((p.offA || 0) + (p.offB || 0)) / 2; p.offA = p.offB = o; }
      const [sx, sy] = port(a, p.sideA, p.offA), [tx, ty] = port(b, p.sideB, p.offB); let pts;
      if (orient === 'h') {
        if (sameRow && segClear(sx, sy, tx, ty, skip)) pts = [[sx, sy], [tx, ty]];
        else if (sameRow) { const gy = a.y - GY / 2 + laneOff('h' + a.r + ':' + Math.min(a.c, b.c)); pts = [[a.cx + p.offA, a.y], [a.cx + p.offA, gy], [b.cx + p.offB, gy], [b.cx + p.offB, b.y]]; }
        else { let mx = dx >= 0 ? b.x - GX / 2 : b.x + b.w + GX / 2; mx += laneOff('vx' + Math.round(mx / 10)); pts = [[sx, sy], [mx, sy], [mx, ty], [tx, ty]];
          if (!segClear(sx, sy, mx, sy, skip)) { const gy = (dy > 0 ? a.y + a.h + GY / 2 : a.y - GY / 2) + laneOff('hy' + Math.round((dy > 0 ? a.y + a.h : a.y) / 10)); pts = [[a.cx, dy > 0 ? a.y + a.h : a.y], [a.cx, gy], [mx, gy], [mx, ty], [tx, ty]]; } }
      } else {
        if (sameCol && segClear(sx, sy, tx, ty, skip)) pts = [[sx, sy], [tx, ty]];
        else if (sameCol) { const gx = a.x + a.w + GX / 2 + laneOff('v' + a.c + ':' + Math.min(a.r, b.r)); pts = [[a.x + a.w, a.cy + p.offA], [gx, a.cy + p.offA], [gx, b.cy + p.offB], [b.x + b.w, b.cy + p.offB]]; }
        else { let my = dy >= 0 ? b.y - GY / 2 : b.y + b.h + GY / 2; my += laneOff('hy' + Math.round(my / 10)); pts = [[sx, sy], [sx, my], [tx, my], [tx, ty]];
          if (!segClear(sx, sy, sx, my, skip)) { const gx = (dx > 0 ? a.x + a.w + GX / 2 : a.x - GX / 2) + laneOff('vx' + Math.round((dx > 0 ? a.x + a.w : a.x) / 10)); pts = [[dx > 0 ? a.x + a.w : a.x, a.cy], [gx, a.cy], [gx, my], [tx, my], [tx, ty]]; } }
      }
      pts = pts.filter((pt, i) => i === 0 || i === pts.length - 1 || !((pts[i - 1][0] === pt[0] && pt[0] === pts[i + 1][0]) || (pts[i - 1][1] === pt[1] && pt[1] === pts[i + 1][1])));
      return { e, pts, segs: pts.slice(0, -1).map((pt, i) => [pt[0], pt[1], pts[i + 1][0], pts[i + 1][1]]) };
    });
    const placed = [...groupLabels, ...avoid];
    routes.forEach((r) => {
      const { e, pts } = r; if (!e.label) return;
      const tw = e.tw, th = e.th; const others = routes.filter((o) => o !== r).flatMap((o) => o.segs);
      const segs = pts.slice(0, -1).map((pt, i) => ({ i, l: Math.hypot(pts[i + 1][0] - pt[0], pts[i + 1][1] - pt[1]) })).sort((u, v) => v.l - u.l);
      const at = (i, t) => [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t];
      const cands = []; segs.forEach(({ i }) => [0.5, 0.33, 0.67, 0.2, 0.8].forEach((t) => cands.push(at(i, t))));
      segs.slice(0, 2).forEach(({ i }) => { const horiz = Math.abs(pts[i + 1][1] - pts[i][1]) < 1; [0.5, 0.35, 0.65].forEach((t) => { const [cx, cy] = at(i, t); if (horiz) cands.push([cx, cy - th / 2 - 5], [cx, cy + th / 2 + 5]); else cands.push([cx - tw / 2 - 6, cy], [cx + tw / 2 + 6, cy]); }); });
      segs.slice(0, 2).forEach(({ i }) => { const horiz = Math.abs(pts[i + 1][1] - pts[i][1]) < 1; const [cx, cy] = at(i, 0.5); if (horiz) cands.push([cx, cy - NH / 2 - th / 2 - 4], [cx, cy + NH / 2 + th / 2 + 4]); else cands.push([cx - NWID / 2 - tw / 2 - 4, cy], [cx + NWID / 2 + tw / 2 + 4, cy]); });
      const bad = (x, y) => x - tw / 2 < 2 || y - th / 2 < 2 || placed.some((q) => Math.abs(q.x - x) < (q.w + tw) / 2 + 4 && Math.abs(q.y - y) < (q.h + th) / 2 + 2) || Object.values(boxes).some((bx) => x + tw / 2 > bx.x - 2 && x - tw / 2 < bx.x + bx.w + 2 && y + th / 2 > bx.y - 2 && y - th / 2 < bx.y + bx.h + 2);
      const onOther = (x, y) => others.some(([x1, y1, x2, y2]) => (Math.abs(y1 - y2) < 1 && Math.abs(y - y1) < th / 2 + 1 && x + tw / 2 > Math.min(x1, x2) && x - tw / 2 < Math.max(x1, x2)) || (Math.abs(x1 - x2) < 1 && Math.abs(x - x1) < tw / 2 + 1 && y + th / 2 > Math.min(y1, y2) && y - th / 2 < Math.max(y1, y2)));
      const ok = cands.find(([x, y]) => !bad(x, y) && !onOther(x, y)) || cands.find(([x, y]) => !bad(x, y)) || cands[0];
      r.label = { x: ok[0], y: ok[1], w: tw, h: th, lines: e.lines };
      placed.push({ x: ok[0], y: ok[1], w: tw, h: th }); W = Math.max(W, ok[0] + tw / 2 + 6); H = Math.max(H, ok[1] + th / 2 + 6);
    });
    return routes.map(({ e, pts, label }) => ({ seam: e.seam, hop: e.hop, from: e.from, to: e.to, pts: pts.map(([x, y]) => [+x.toFixed(1), +y.toFixed(1)]), label }));
  }

  const seamRoutes = route(seamE);
  const importRoutes = route(importE);
  const seamLabels = seamRoutes.filter((r) => r.label).map((r) => r.label);
  const hopRoutes = hopE.map((e) => route([e], seamLabels)[0]).filter(Boolean);   // each shows alone, during its step, clear of the seam labels
  return { W: Math.ceil(W), H: Math.ceil(H), boxes, nodes, groups, seamRoutes, importRoutes, hopRoutes };
}
