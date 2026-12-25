/* FitHouse engine — geometry, tiling (MILP) and rigid-block limit analysis (LP).
   Runs in the page (geometry helpers), in a Web Worker (solvers) and in Node (tests).
   Units: cells of 100 mm; lattice of 600 mm = 6 cells.  One part = 700×1900×100 mm = 108 cells. */
(function (root) {
  'use strict';

  // ------------------------------------------------------------------ the part
  const PROFILE = [[700,1900],[500,1900],[500,1800],[200,1800],[200,1900],[100,1900],[100,1700],[0,1700],
    [0,1400],[100,1400],[100,1100],[0,1100],[0,800],[100,800],[100,500],[0,500],[0,200],
    [100,200],[100,100],[200,100],[200,0],[500,0],[500,100],[700,100],[700,200],[600,200],
    [600,500],[700,500],[700,800],[600,800],[600,1100],[700,1100],[700,1400],[600,1400],
    [600,1700],[700,1700]];

  const PART = (function () {
    const S = [];
    for (let i = 0; i < 7; i++) for (let j = 0; j < 19; j++) {
      let ok = false;
      if (j === 0) ok = i >= 2 && i <= 4;
      else if (j === 18) ok = i === 1 || i === 5 || i === 6;
      else if (i >= 1 && i <= 5) ok = !(j === 1 && i === 0);
      if (i === 0) ok = [2, 3, 4].includes(j % 6);
      if (i === 6) ok = [5, 0, 1].includes(j % 6) && j !== 0;
      if (j === 0) ok = i >= 2 && i <= 4;
      if (j === 18) ok = i === 1 || i === 5 || i === 6;
      if (ok) S.push([i, j]);
    }
    return S;
  })();
  if (PART.length !== 108) throw new Error('part model');

  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];

  // part = [ux,uy,uz, vx,vy,vz, cx,cy,cz (cell-index base), body]
  function partCells(p) {
    const out = [];
    for (const [i, j] of PART) out.push([p[6] + i*p[0] + j*p[3], p[7] + i*p[1] + j*p[4], p[8] + i*p[2] + j*p[5]]);
    return out;
  }

  // ------------------------------------------------------------------ panel metric
  // one lattice pitch a = 6 cells of widths [t, w, w, w, w, w], w = (a - t) / 5   (mm)
  function Metric(a, t) {
    const w = (a - t) / 5, g = [0, t, t + w, t + 2*w, t + 3*w, t + 4*w];
    return { a, t, X(c) { const k = Math.floor(c / 6); return k * a + g[c - 6*k]; },
      panel: [a + t, 3*a + t, t] };
  }
  // body offset (in thicknesses): rigid shift of o*t; panels themselves are never altered
  const partOff = p => p.length >= 13 ? [p[10], p[11], p[12]] : [0, 1, 2].map(k => ((p[6 + k] % 6) + 6) % 6);
  const realX = (M, c, o) => M.X(c - o) + o * M.t;
  const needsRefined = (parts, M) => !!cutPlan(parts) || Math.abs((M.a - M.t) / 5 - M.t) > 1e-9 && parts.some(p => partOff(p).some(x => x));
  // ------------------------------------------------------------------ mutual cuts
  // Where two panels claim the same cells (an overlapping corner, or an upper wall meeting the storey level), BOTH are
  // trimmed so that they share the place: every overlap block is halved between its panels, never taken from one only.
  // Panels are cut in half-cell steps: what is left of a cell is an 8-bit mask over its octants (bit hu + 2 hv + 4 hw,
  // in the panel's own axes u, v, w = u x v), so two panels are the same type exactly when their masks agree.
  const PIDX = new Map(PART.map(([i, j], q) => [i * 32 + j, q]));
  const partAxes = p => { const u = p.slice(0, 3), v = p.slice(3, 6); return [u, v, cross(u, v)]; };
  // world octant (hx, hy, hz) of a cell -> bit in the panel's own axes
  function octBit(ax, h) {
    let b = 0;
    for (let a = 0; a < 3; a++) for (let k = 0; k < 3; k++) if (ax[a][k]) b |= (ax[a][k] > 0 ? h[k] : 1 - h[k]) << a;
    return b;
  }
  const OCT = [0, 1, 2, 3, 4, 5, 6, 7].map(i => [i & 1, (i >> 1) & 1, (i >> 2) & 1]);
  // blocks of cells claimed by the same two (or more) panels of one shell: {ps, cells, lo, n}
  function overlapBlocks(parts) {
    const own = new Map();
    parts.forEach((p, pi) => {
      const o = p.length >= 13 && (p[10] || p[11] || p[12]) ? p[10] + ',' + p[11] + ',' + p[12] : '', tag = (p[9] || 0) + '|' + o + '|';
      partCells(p).forEach((c, q) => { const k = tag + ck(c[0], c[1], c[2]), e = own.get(k); if (e === undefined) own.set(k, [pi, q]); else { e.push(pi, q); e.c = c; e.tag = tag; } });
    });
    const by = new Map();
    for (const e of own.values()) {
      if (e.length < 4) continue;
      const ps = [], qs = []; for (let i = 0; i < e.length; i += 2) { ps.push(e[i]); qs.push(e[i + 1]); }
      const g = e.tag + ps.join('-'); if (!by.has(g)) by.set(g, new Map()); by.get(g).set(e.c.join(','), { c: e.c, ps, qs });
    }
    const out = [];
    for (const g of by.values()) while (g.size) {
      // grow a box from the lowest cell left
      const s = [...g.values()].sort((a, b) => a.c[2] - b.c[2] || a.c[1] - b.c[1] || a.c[0] - b.c[0])[0], lo = s.c, n = [1, 1, 1];
      const has = (d, at) => { const r = [0, 1, 2].map(k => k === d ? [at] : [...Array(n[k]).keys()]); for (const x of r[0]) for (const y of r[1]) for (const z of r[2]) if (!g.has([lo[0] + x, lo[1] + y, lo[2] + z].join(','))) return false; return true; };
      for (let d = 0; d < 3; d++) while (has(d, n[d])) n[d]++;
      const cells = [];
      for (let x = 0; x < n[0]; x++) for (let y = 0; y < n[1]; y++) for (let z = 0; z < n[2]; z++) { const k = [lo[0] + x, lo[1] + y, lo[2] + z].join(','); cells.push(g.get(k)); g.delete(k); }
      out.push({ ps: s.ps, cells, lo, n });
    }
    return out;
  }
  // the ways to share one block: halved along an axis d, the panel ps[lowBy] keeping the low half.
  // Every option must leave each piece attached to the rest of its panel by a full-size face.
  function blockOptions(parts, b, claimed) {
    const out = [], axes = b.ps.map(pi => partAxes(parts[pi]));
    const take = (d, i, cell, pos, tot, low) => {      // mask of the octants panel i keeps in this cell
      let m = 0;
      for (const h of OCT) if ((2 * pos + h[d] < tot) === low) m |= 1 << octBit(axes[i], h);
      return m;
    };
    if (b.ps.length === 2) for (let d = 0; d < 3; d++) for (const lowBy of [0, 1]) {
      const masks = b.ps.map((pi, i) => b.cells.map(e => [e.qs[i], take(d, i, e, e.c[d] - b.lo[d], b.n[d], i === lowBy)]));
      out.push({ d, lowBy, masks, flat: d === 2 });
    }
    else {      // three or more panels on one corner cube (rare): equal slices are not possible in half cells; halve, then halve again
      for (let d = 0; d < 3; d++) for (let e = 0; e < 3; e++) if (e !== d) for (let f = 0; f < b.ps.length; f++) for (const s of [0, 1]) {
        const rest = b.ps.map((_, i) => i).filter(i => i !== f), g = [0, 1, 2].find(k => k !== d && k !== e);
        const who = h => h[d] === s ? f : rest.length === 2 ? rest[h[e]] : rest[Math.min(rest.length - 1, h[e] * 2 + h[g])];
        out.push({ d, lowBy: f, flat: d === 2 || e === 2 || rest.length > 2, masks: b.ps.map((pi, i) => b.cells.map(c => [c.qs[i], OCT.reduce((m, h) => who(h) === i ? m | 1 << octBit(axes[i], h) : m, 0)])) });
      }
    }
    const mid = b.ps.map(pi => { const p = parts[pi]; return p[8] + 3 * p[2] + 9 * p[5]; });       // the higher panel rests on the lower one, never the other way round
    const good = o => !(b.ps.length === 2 && o.d === 2 && (mid[o.lowBy] - mid[1 - o.lowBy]) > 1) && o.masks.every((mk, i) => attached(mk, claimed.get(b.ps[i])));
    // the overlap is always divided by an upright plane (side by side or face to face);
    // a level cut (one above the other) is left only for a block that cannot be divided any other way
    const ok = out.filter(good), up = ok.filter(o => !o.flat);
    return up.length ? up : ok.length ? ok : out;
  }
  // is what panel keeps in a block joined to its own (unclaimed) cells across a face? mk = [[q, mask]...]
  function attached(mk, cl) {
    const M = new Map(mk), seen = new Set(), st = [];
    const nb = (q, bit, a) => {          // the octant next to (q, bit) along local axis a: [q2, bit2]
      const h = (bit >> a) & 1, f = bit ^ (1 << a);
      return [[q, f], a === 2 ? null : (() => { const [i, j] = PART[q], s = h ? 1 : -1, r = PIDX.get((i + (a === 0 ? s : 0)) * 32 + j + (a === 1 ? s : 0)); return r === undefined ? null : [r, f]; })()];
    };
    let total = 0;
    for (const [q, m] of mk) for (let b = 0; b < 8; b++) if (m >> b & 1) {
      total++;
      for (let a = 0; a < 2; a++) { const r = nb(q, b, a)[1]; if (r && !M.has(r[0]) && !cl.has(r[0])) { const k = q * 8 + b; if (!seen.has(k)) { seen.add(k); st.push([q, b]); } } }
    }
    while (st.length) {
      const [q, b] = st.pop();
      for (let a = 0; a < 3; a++) for (const r of nb(q, b, a)) if (r && M.has(r[0]) && (M.get(r[0]) >> r[1] & 1)) { const k = r[0] * 8 + r[1]; if (!seen.has(k)) { seen.add(k); st.push(r); } }
    }
    return seen.size === total && total > 0;
  }
  const planMemo = new WeakMap();
  // null when no two panels overlap; else { keep: per panel null | Map(q -> mask), blocks, types, typeOf }
  function cutPlan(parts) {
    if (!planMemo.has(parts)) planMemo.set(parts, planOf(parts));
    return planMemo.get(parts);
  }
  function planOf(parts, rounds) {      // rounds: a quick look (for comparing many layouts)
    const blocks = overlapBlocks(parts); let plan = null;
    if (blocks.length) {
      const claimed = new Map();
      blocks.forEach(b => b.ps.forEach((pi, i) => { if (!claimed.has(pi)) claimed.set(pi, new Set()); b.cells.forEach(c => claimed.get(pi).add(c.qs[i])); }));
      blocks.forEach(b => { b.opts = blockOptions(parts, b, claimed); });
      const pick = (API.choose || choose)(parts, blocks, rounds);
      const keep = parts.map(() => null);
      blocks.forEach((b, bi) => { b.pick = b.opts[pick[bi]]; b.ps.forEach((pi, i) => { if (!keep[pi]) keep[pi] = new Map(); b.pick.masks[i].forEach(([q, m]) => keep[pi].set(q, m)); }); });
      const sigs = keep.map(k => k ? [...k].sort((x, y) => x[0] - y[0]).map(([q, m]) => q + ':' + m).join(' ') : ''), types = [], idx = new Map();
      keep.forEach((k, pi) => { if (!k) return; const s = sigs[pi]; if (!idx.has(s)) { idx.set(s, types.length); types.push({ sig: s, keep: k, parts: [] }); } types[idx.get(s)].parts.push(pi); });
      types.sort((x, y) => y.parts.length - x.parts.length || x.parts[0] - y.parts[0]);
      const typeOf = parts.map(() => -1); types.forEach((t, i) => t.parts.forEach(pi => { typeOf[pi] = i; }));
      plan = { keep, blocks, types, typeOf, cost: blocks.reduce((t, b, bi) => t + cutCost(b, b.pick, nAxOf(parts)), 0) };
    }
    return plan;
  }
  // blocks where an upper wall lands inside the roof below (roof on both sides of it): that storey's walls are put
  // together slightly raised and lowered together
  function markInner(parts, blocks, nAx) {
    const H = new Set(); parts.forEach((p, i) => { if (nAx[i] === 2) partCells(p).forEach(c => H.add(ck(c[0], c[1], c[2]))); });
    blocks.forEach(b => {
      const w = b.ps.find(pi => nAx[pi] !== 2), f = b.ps.find(pi => nAx[pi] === 2); b.inner = false; if (w === undefined || f === undefined) return;
      const c = b.lo.slice(), d = c.slice(); c[nAx[w]] -= 1; d[nAx[w]] += b.n[nAx[w]]; b.inner = H.has(ck(c[0], c[1], c[2])) && H.has(ck(d[0], d[1], d[2]));
    });
  }
  const nAxOf = parts => parts.map(p => { const w = cross(p.slice(0, 3), p.slice(3, 6)); return w[0] ? 0 : w[1] ? 1 : 2; });
  // Which option for which block: the fewest different trimmed panels, then the structurally better cuts.
  // Search: repeated descent with two moves (one block; one whole panel copying the pattern of another), fixed seed.
  function choose(parts, blocks, rounds) {
    const nAx = nAxOf(parts);
    markInner(parts, blocks, nAx);
    const cost = blocks.map(b => b.opts.map(o => cutCost(b, o, nAx)));
    const str = blocks.map(b => b.opts.map(o => o.masks.map(mk => mk.map(([q, m]) => q + ':' + m).sort().join(' '))));
    const at = new Map();                 // panel -> [[block, side], ...]
    blocks.forEach((b, bi) => b.ps.forEach((pi, i) => { if (!at.has(pi)) at.set(pi, []); at.get(pi).push([bi, i]); }));
    const pans = [...at.keys()], sig = (pi, pk) => at.get(pi).map(([bi, i]) => str[bi][pk[bi]][i]).sort().join('|');
    // the same trim seen from a panel, wherever it occurs: "every panel trimmed like this" is changed in one move
    const strIx = new Map(); blocks.forEach((b, bi) => b.opts.forEach((o, oi) => str[bi][oi].forEach((x, i) => { if (!strIx.has(x)) strIx.set(x, []); strIx.get(x).push([bi, i, oi]); })));
    let r = 12345; const rnd = n => { r = (r * 16807) % 2147483647; return r % n; };
    let best = null;
    const cheapest = blocks.map((b, bi) => cost[bi].indexOf(Math.min(...cost[bi])));
    const strictN = rounds ? 1 : blocks.length > 60 ? 2 : 4, R = strictN + (rounds ? rounds - 1 : blocks.length > 120 ? 3 : blocks.length > 60 ? 6 : 12);
    for (let round = 0; round < R; round++) {
      // the first rounds look only among the strongest cuts (full thickness kept), which the free search can miss
      const strict = round < strictN, okOpt = blocks.map((b, bi) => b.opts.map((_, i) => i).filter(i => !strict || cost[bi][i] <= cost[bi][cheapest[bi]]));
      const pk = blocks.map((b, bi) => round === 0 ? cheapest[bi] : okOpt[bi][rnd(okOpt[bi].length)]);
      const cnt = new Map(), S = new Map();
      for (const pi of pans) { const s = sig(pi, pk); S.set(pi, s); cnt.set(s, (cnt.get(s) || 0) + 1); }
      let c = blocks.reduce((t, b, bi) => t + cost[bi][pk[bi]], 0), score = cnt.size * 1000 + c;
      const attempt = (ch, T) => {        // ch = [[block, option], ...]
        if (strict && ch.some(([bi, o]) => cost[bi][o] > cost[bi][cheapest[bi]])) return false;
        const old = ch.map(([bi]) => [bi, pk[bi]]), ps = new Set(); let dc = 0;
        for (const [bi, o] of ch) { dc += cost[bi][o] - cost[bi][pk[bi]]; pk[bi] = o; blocks[bi].ps.forEach(p => ps.add(p)); }
        const back = []; for (const p of ps) { const s0 = S.get(p), s1 = sig(p, pk); if (s0 === s1) continue; back.push([p, s0]); const k = cnt.get(s0) - 1; if (k) cnt.set(s0, k); else cnt.delete(s0); cnt.set(s1, (cnt.get(s1) || 0) + 1); S.set(p, s1); }
        const ns = cnt.size * 1000 + c + dc, d = ns - score;
        if (d < 0 || (d === 0 && rnd(4) === 0) || (T > 0 && rnd(1000000) / 1000000 < Math.exp(-d / T))) { score = ns; c += dc; return true; }
        for (const [p, s0] of back) { const s1 = S.get(p), k = cnt.get(s1) - 1; if (k) cnt.set(s1, k); else cnt.delete(s1); cnt.set(s0, (cnt.get(s0) || 0) + 1); S.set(p, s0); }
        for (const [bi, o] of old) pk[bi] = o; return false;
      };
      const N = 150 * blocks.length;
      for (let it = 0; it < N; it++) {
        const T = it < 0.8 * N ? 600 * Math.pow(0.01, it / (0.8 * N)) : 0;
        const mv = rnd(6);
        if (mv === 0) {                    // replace one trim by another on every panel that has it
          const bi = rnd(blocks.length), i = rnd(blocks[bi].ps.length), x = str[bi][pk[bi]][i], y = str[bi][rnd(blocks[bi].opts.length)][i]; if (x === y) continue;
          const ch = new Map();
          for (const [bj, ij, oj] of strIx.get(x)) if (pk[bj] === oj && !ch.has(bj)) { const o = str[bj].findIndex(z => z[ij] === y); if (o >= 0) ch.set(bj, o); }
          if (ch.size) attempt([...ch], T);
        } else if (mv < 4) {               // make a panel equal to another one, where its blocks allow it
          const p = pans[rnd(pans.length)], want = S.get(pans[rnd(pans.length)]); if (want === S.get(p)) continue;
          const W = new Set(want.split('|')), ch = []; if (W.size !== at.get(p).length) continue;
          for (const [bi, i] of at.get(p)) { const o = str[bi].findIndex(x => W.has(x[i])); if (o < 0) { ch.length = 0; break; } if (o !== pk[bi]) ch.push([bi, o]); }
          if (ch.length) attempt(ch, T);
        } else { const bi = rnd(blocks.length), o = rnd(blocks[bi].opts.length); if (o !== pk[bi]) attempt([[bi, o]], T); }
        if (T === 0 && (!best || score < best.score)) best = { score, pk: pk.slice() };
      }
      if (!best || score < best.score) best = { score, pk: pk.slice() };
    }
    return best.pk;
  }
  // structural preference between the upright cuts (see verify/mutual_cuts_2026-12-25):
  //  along the joint line: both panels keep their full thickness (both OSB skins) and stay interlocked like the other fingers  0
  //  through the thickness of a wall: a half-thick tongue                                                                     2
  function cutCost(b, o, nAx) {
    const thin = b.ps.filter(pi => nAx[pi] === o.d).length;      // panels cut to half their thickness
    return thin * 2 + (o.flat ? 10 : 0);
  }
  // real boxes (mm) of what is left of panel pi after the mutual cuts
  function partBoxes(parts, pi, M) {
    const p = parts[pi], o = partOff(p), plan = cutPlan(parts), kp = plan && plan.keep[pi], out = [], ax = kp && partAxes(p);
    partCells(p).forEach((c, q) => {
      const lo = [0, 1, 2].map(k => realX(M, c[k], o[k])), hi = [0, 1, 2].map(k => realX(M, c[k] + 1, o[k]));
      const m = kp && kp.has(q) ? kp.get(q) : 255;
      if (m === 255) { out.push([lo, hi]); return; }
      const has = OCT.map(h => (m >> octBit(ax, h)) & 1);          // merge octants into halves where possible
      const mid = [0, 1, 2].map(k => (lo[k] + hi[k]) / 2);
      for (let d = 0; d < 3; d++) for (const s of [0, 1]) if (OCT.every((h, i) => !!has[i] === (h[d] === s))) { const a = lo.slice(), b = hi.slice(); if (s) a[d] = mid[d]; else b[d] = mid[d]; out.push([a, b]); return; }
      OCT.forEach((h, i) => { if (has[i]) out.push([[0, 1, 2].map(k => h[k] ? mid[k] : lo[k]), [0, 1, 2].map(k => h[k] ? hi[k] : mid[k])]); });
    });
    return out;
  }
  // what is left of a panel, in half cells (world index 2c + h)
  function halfCells(parts, pi) {
    const p = parts[pi], plan = cutPlan(parts), kp = plan && plan.keep[pi], ax = partAxes(p), out = [];
    partCells(p).forEach((c, q) => { const m = kp && kp.has(q) ? kp.get(q) : 255; for (const h of OCT) if (m >> octBit(ax, h) & 1) out.push([2 * c[0] + h[0], 2 * c[1] + h[1], 2 * c[2] + h[2]]); });
    return out;
  }
  // common refinement of all bodies' cell grids (exact real geometry of shifted bodies)
  function refinedGrid(parts, M) {
    const boxes = [];
    parts.forEach((p, pi) => {
      for (const [lo, hi] of partBoxes(parts, pi, M)) boxes.push([pi, lo, hi]);
    });
    const r6 = x => Math.round(x * 1e6) / 1e6;
    const br = [0, 1, 2].map(k => { const S = new Set(); boxes.forEach(b => { S.add(r6(b[1][k])); S.add(r6(b[2][k])); }); return [...S].sort((a, b) => a - b); });
    const idx = br.map(arr => new Map(arr.map((v, i) => [v, i])));
    return { boxes, br, idx, r6 };
  }
  function realOverlap(parts, M) {
    if (!needsRefined(parts, M)) return 0;
    const { boxes, br, idx, r6 } = refinedGrid(parts, M);
    const owner = new Map(); let vol = 0;
    for (const [pi, lo, hi] of boxes) {
      const R = [0, 1, 2].map(k => [idx[k].get(r6(lo[k])), idx[k].get(r6(hi[k]))]);
      for (let x = R[0][0]; x < R[0][1]; x++) for (let y = R[1][0]; y < R[1][1]; y++) for (let z = R[2][0]; z < R[2][1]; z++) {
        const key = (x * 8192 + y) * 8192 + z, q = owner.get(key);
        if (q === undefined) owner.set(key, pi);
        else if (q !== pi) vol += (br[0][x + 1] - br[0][x]) * (br[1][y + 1] - br[1][y]) * (br[2][z + 1] - br[2][z]);
      }
    }
    return vol;   // mm^3
  }
  const ck = (x, y, z) => ((x + 1024) * 2048 + (y + 1024)) * 2048 + (z + 1024);

  // ------------------------------------------------------------------ assembly order
  function assemblyOrder(parts) {
    const cells = parts.map(partCells), n = parts.length;
    const blockers = [];
    for (let d = 0; d < 6; d++) { blockers.push([]); for (let p = 0; p < n; p++) blockers[d].push(new Set()); }
    for (let ax = 0; ax < 3; ax++) {
      const lines = new Map();
      cells.forEach((cs, p) => {
        for (const c of cs) {
          const key = ax === 0 ? c[1]*4096 + c[2] : ax === 1 ? c[0]*4096 + c[2] : c[0]*4096 + c[1];
          let L = lines.get(key); if (!L) { L = new Map(); lines.set(key, L); }
          const mm = L.get(p); const val = c[ax];
          if (!mm) L.set(p, [val, val]); else { if (val < mm[0]) mm[0] = val; if (val > mm[1]) mm[1] = val; }
        }
      });
      for (const L of lines.values()) {
        if (L.size < 2) continue;
        const ent = [...L.entries()];
        for (const [p, a] of ent) for (const [q, b] of ent) {
          if (p === q) continue;
          if (a[0] < b[1]) blockers[2*ax][p].add(q);
          if (a[1] > b[0]) blockers[2*ax+1][p].add(q);
        }
      }
    }
    const alive = new Set([...Array(n).keys()]), order = [];
    let changed = true;
    while (alive.size && changed) {
      changed = false;
      for (const p of [...alive].sort((a, b) => a - b)) {
        for (let d = 0; d < 6; d++) {
          let free = true;
          for (const q of blockers[d][p]) if (alive.has(q)) { free = false; break; }
          if (free) { order.push(p); alive.delete(p); changed = true; break; }
        }
      }
    }
    const removable = order.length;
    // assembly = reverse disassembly; parts that could not be removed go last (by height)
    const rest = [...alive].sort((a, b) => minZ(cells[a]) - minZ(cells[b]));
    return { order: order.reverse().concat(rest), complete: removable === n, removable };
  }
  const minZ = cs => cs.reduce((m, c) => Math.min(m, c[2]), 1e9);

  // ------------------------------------------------------------------ contact model
  function hull(pts) {
    const P = [...new Map(pts.map(p => [p[0] + ',' + p[1], p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (P.length <= 2) return P;
    const cr = (o, a, b) => (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0]);
    const lo = [], hi = [];
    for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length-2], lo[lo.length-1], p) <= 1e-12) lo.pop(); lo.push(p); }
    for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (hi.length >= 2 && cr(hi[hi.length-2], hi[hi.length-1], p) <= 1e-12) hi.pop(); hi.push(p); }
    return lo.slice(0, -1).concat(hi.slice(0, -1));
  }

  // sub = 0: one point at each corner of the convex hull of every contact patch (fast; the preliminary analysis).
  // sub = s > 0: every cell face of a patch is cut into s×s pieces with a point at each corner, the area shared out evenly
  // (the detailed analysis; converged within the stick-slip scatter at s = 3, see verify/convergence_2026-12-17).
  function subPts(pts, a, b, ax, c, o, rects, s) {
    const acc = new Map();
    for (const [u0, u1, v0, v1] of rects) {
      const dA = (u1 - u0) * (v1 - v0) / (s * s) / 4;
      for (let i = 0; i < s; i++) for (let j = 0; j < s; j++) for (let di = 0; di < 2; di++) for (let dj = 0; dj < 2; dj++) {
        const u = u0 + (u1 - u0) * (i + di) / s, v = v0 + (v1 - v0) * (j + dj) / s, k = Math.round(u * 1e5) + ',' + Math.round(v * 1e5);
        const e = acc.get(k); if (e) e[2] += dA; else acc.set(k, [u, v, dA]);
      }
    }
    for (const [u, v, A] of acc.values()) { const P = [0, 0, 0]; P[ax] = c; P[o[0]] = u; P[o[1]] = v; pts.push([a, b, ax, P, A]); }
  }

  function contactModel(parts, metric, sub) {
    const M = metric || Metric(600, 100);
    if (needsRefined(parts, M)) return contactModelRefined(parts, M, sub);
    const X = c => M.X(c);
    const cells = parts.map(partCells);
    const owner = new Map(); let zmin = 1e9;
    cells.forEach((cs, b) => cs.forEach(c => { owner.set(ck(c[0], c[1], c[2]), b); if (c[2] < zmin) zmin = c[2]; }));
    const com = [], vol = [];
    cells.forEach((cs, b) => {
      const s3 = [0, 0, 0]; let V = 0;
      for (const c of cs) {
        if (owner.get(ck(c[0], c[1], c[2])) !== b) continue;
        const lo = [X(c[0]), X(c[1]), X(c[2])], wd = [X(c[0]+1)-lo[0], X(c[1]+1)-lo[1], X(c[2]+1)-lo[2]];
        const v = wd[0]*wd[1]*wd[2]; V += v;
        for (let k = 0; k < 3; k++) s3[k] += v * (lo[k] + wd[k]/2);
      }
      if (!V) { V = 1; s3[0] = s3[1] = s3[2] = 0; }
      com.push(s3.map(x => x / V / 1000)); vol.push(V);
    });
    const meanV = vol.reduce((x, y) => x + y, 0) / vol.length;
    const m = vol.map(v => v / meanV);
    const inter = new Map();
    const add = (key, sq) => { let L = inter.get(key); if (!L) { L = []; inter.set(key, L); } L.push(sq); };
    cells.forEach((cs, a) => {
      for (const c of cs) {
        if (owner.get(ck(c[0], c[1], c[2])) !== a) continue;
        for (let ax = 0; ax < 3; ax++) {
          const n = c.slice(); n[ax] += 1;
          const b = owner.get(ck(n[0], n[1], n[2]));
          if (b !== undefined && b !== a) {
            const o = [0, 1, 2].filter(k => k !== ax);
            add(a + '|' + b + '|' + ax + '|' + (c[ax] + 1), [c[o[0]], c[o[1]]]);
          }
        }
        if (c[2] === zmin) add('-1|' + a + '|2|' + zmin, [c[0], c[1]]);
      }
    });
    const pts = [];
    for (const [key, sq] of inter) {
      const [a, b, ax, coord] = key.split('|').map(Number);
      const o = [0, 1, 2].filter(k => k !== ax);
      const set = new Set(sq.map(s => s[0] * 100000 + s[1])), seen = new Set();
      for (const s of sq) {
        const k0 = s[0] * 100000 + s[1]; if (seen.has(k0)) continue;
        const comp = [], st = [s]; seen.add(k0);
        while (st.length) {
          const p = st.pop(); comp.push(p);
          for (const d of [[1,0],[-1,0],[0,1],[0,-1]]) {
            const q = [p[0]+d[0], p[1]+d[1]], kq = q[0]*100000 + q[1];
            if (set.has(kq) && !seen.has(kq)) { seen.add(kq); st.push(q); }
          }
        }
        const corners = []; let area = 0;
        for (const p of comp) { area += (X(p[0]+1) - X(p[0])) * (X(p[1]+1) - X(p[1])) / 1e6; for (const dx of [0, 1]) for (const dy of [0, 1]) corners.push([X(p[0]+dx) / 1000, X(p[1]+dy) / 1000]); }
        if (sub) { subPts(pts, a, b, ax, X(coord) / 1000, o, comp.map(p => [X(p[0]) / 1000, X(p[0]+1) / 1000, X(p[1]) / 1000, X(p[1]+1) / 1000]), sub); continue; }
        const H = hull(corners);
        for (const [x, y] of H) { const P = [0, 0, 0]; P[ax] = X(coord) / 1000; P[o[0]] = x; P[o[1]] = y; pts.push([a, b, ax, P, area / H.length]); }
      }
    }
    return { nb: parts.length, pts, com, m };
  }

  function contactModelRefined(parts, M, sub) {
    const { boxes, br, idx, r6 } = refinedGrid(parts, M);
    const nb = parts.length, com = parts.map(() => [0, 0, 0]), vol = parts.map(() => 0);
    const owner = new Map(); let zmin = 1e9;
    const key = (x, y, z) => (x * 8192 + y) * 8192 + z;
    for (const [pi, lo, hi] of boxes) {
      const V = (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]); vol[pi] += V;
      for (let k = 0; k < 3; k++) com[pi][k] += V * (lo[k] + hi[k]) / 2;
      const R = [0, 1, 2].map(k => [idx[k].get(r6(lo[k])), idx[k].get(r6(hi[k]))]);
      for (let x = R[0][0]; x < R[0][1]; x++) for (let y = R[1][0]; y < R[1][1]; y++) for (let z = R[2][0]; z < R[2][1]; z++) { owner.set(key(x, y, z), pi); if (z < zmin) zmin = z; }
    }
    const meanV = vol.reduce((a, b) => a + b, 0) / nb;
    const m = vol.map(v => v / meanV), comM = com.map((c, i) => c.map(x => x / vol[i] / 1000));
    const inter = new Map();
    const add = (k, sq) => { let L = inter.get(k); if (!L) { L = []; inter.set(k, L); } L.push(sq); };
    for (const [kk, a] of owner) {
      const z = kk % 8192, y = Math.floor(kk / 8192) % 8192, x = Math.floor(kk / 8192 / 8192), c = [x, y, z];
      for (let ax = 0; ax < 3; ax++) {
        const n = c.slice(); n[ax] += 1; const b = owner.get(key(n[0], n[1], n[2]));
        if (b !== undefined && b !== a) { const o = [0, 1, 2].filter(k => k !== ax); add(a + '|' + b + '|' + ax + '|' + (c[ax] + 1), [c[o[0]], c[o[1]]]); }
      }
      if (z === zmin) add('-1|' + a + '|2|' + zmin, [x, y]);
    }
    const pts = [];
    for (const [k, sq] of inter) {
      const [a, b, ax, coord] = k.split('|').map(Number), o = [0, 1, 2].filter(q => q !== ax);
      const set = new Set(sq.map(s => s[0] * 100000 + s[1])), seen = new Set();
      for (const s of sq) {
        const k0 = s[0] * 100000 + s[1]; if (seen.has(k0)) continue;
        const comp = [], st = [s]; seen.add(k0);
        while (st.length) {
          const p = st.pop(); comp.push(p);
          for (const d of [[1,0],[-1,0],[0,1],[0,-1]]) { const q = [p[0]+d[0], p[1]+d[1]], kq = q[0]*100000 + q[1]; if (set.has(kq) && !seen.has(kq)) { seen.add(kq); st.push(q); } }
        }
        const corners = []; let area = 0;
        for (const p of comp) { area += (br[o[0]][p[0] + 1] - br[o[0]][p[0]]) * (br[o[1]][p[1] + 1] - br[o[1]][p[1]]) / 1e6; for (const dx of [0, 1]) for (const dy of [0, 1]) corners.push([br[o[0]][p[0] + dx] / 1000, br[o[1]][p[1] + dy] / 1000]); }
        if (sub) { subPts(pts, a, b, ax, br[ax][coord] / 1000, o, comp.map(p => [br[o[0]][p[0]] / 1000, br[o[0]][p[0]+1] / 1000, br[o[1]][p[1]] / 1000, br[o[1]][p[1]+1] / 1000]), sub); continue; }
        const H = hull(corners);
        for (const [X, Y] of H) { const P = [0, 0, 0]; P[ax] = br[ax][coord] / 1000; P[o[0]] = X; P[o[1]] = Y; pts.push([a, b, ax, P, area / H.length]); }
      }
    }
    return { nb, pts, com: comM, m };
  }

  const NG = 8;
  function capacityLP(model, mu, muGround, dir) {
    // columns x0..: generator multipliers; L: lambda.  rows: 6 per body.
    const rows = []; for (let i = 0; i < 6 * model.nb; i++) rows.push([]);
    let col = 0;
    for (const [a, b, ax, P] of model.pts) {
      const o = [0, 1, 2].filter(k => k !== ax), mui = a < 0 ? muGround : mu;
      for (let g = 0; g < NG; g++) {
        const th = 2 * Math.PI * g / NG, F = [0, 0, 0];
        F[ax] = 1; F[o[0]] = mui * Math.cos(th); F[o[1]] = mui * Math.sin(th);
        for (const [body, s] of [[b, 1], [a, -1]]) {
          if (body < 0) continue;
          const c = model.com[body], r = [P[0]-c[0], P[1]-c[1], P[2]-c[2]], M = cross(r, F);
          for (let k = 0; k < 3; k++) {
            if (F[k] !== 0) rows[6*body + k].push([s * F[k], col]);
            if (Math.abs(M[k]) > 1e-12) rows[6*body + 3 + k].push([s * M[k], col]);
          }
        }
        col++;
      }
    }
    const fmt = x => { const s = Math.abs(x) < 1e-12 ? '0' : (+x.toPrecision(12)).toString(); return s; };
    const lines = ['Maximize', ' obj: L', 'Subject To'];
    for (let i = 0; i < model.nb; i++) {
      for (let k = 0; k < 6; k++) {
        const terms = rows[6*i + k].slice();
        if (k < 2) terms.push([model.m[i] * dir[k], 'L']);
        let s = ' r' + (6*i + k) + ':', cnt = 0;
        for (const [c, v] of terms) {
          if (c === 0) continue;
          s += (c >= 0 ? ' + ' : ' - ') + fmt(Math.abs(c)) + ' ' + (typeof v === 'string' ? v : 'x' + v);
          if (++cnt % 8 === 0) s += '\n  ';
        }
        if (!cnt) s += ' 0 x0';
        s += ' = ' + (k === 2 ? fmt(model.m[i]) : '0');
        lines.push(s);
      }
    }
    lines.push('Bounds', ' 0 <= L <= 2', 'End');
    return lines.join('\n');
  }

  function solveCapacity(highs, model, mu, muGround, deg) {
    const th = deg * Math.PI / 180, dir = [Math.cos(th), Math.sin(th)];
    const lp = capacityLP(model, mu, muGround, dir);
    let sol;
    try { sol = highs.solve(lp, { solver: 'simplex', time_limit: 60 }); }
    catch (e) { return { lam: NaN, mech: null, err: String(e) }; }
    if (sol.Status === 'Infeasible') return { lam: 0, mech: null };
    if (sol.Status !== 'Optimal') return { lam: NaN, mech: null, err: sol.Status };
    const lam = sol.Columns.L ? sol.Columns.L.Primal : 0;
    const dual = new Map(sol.Rows.map(r => [r.Name, r.Dual]));
    const v = []; let work = 0, mx = 0;
    for (let i = 0; i < model.nb; i++) {
      const row = []; for (let k = 0; k < 6; k++) row.push(dual.get('r' + (6*i + k)) || 0);
      v.push(row); work += model.m[i] * (row[0] * dir[0] + row[1] * dir[1]);
    }
    if (work < 0) v.forEach(r => { for (let k = 0; k < 6; k++) r[k] = -r[k]; });
    v.forEach(r => r.forEach(x => { mx = Math.max(mx, Math.abs(x)); }));
    return { lam, mech: v.map(r => r.map(x => mx ? x / mx : 0)) };
  }

  // ------------------------------------------------------------------ tiling (single part type, MILP)
  const AXV = [[1,0,0],[0,1,0],[0,0,1]];
  const add3 = (a, b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
  const sc3 = (a, s) => [a[0]*s, a[1]*s, a[2]*s];
  const k3 = p => p.join(',');
  const argmaxAbs = d => { let m = 0; for (let k = 1; k < 3; k++) if (Math.abs(d[k]) > Math.abs(d[m])) m = k; return m; };

  function squareKey(p, d1, d2) {
    const pts = [p, add3(p, d1), add3(p, d2), add3(add3(p, d1), d2)];
    const mn = [0, 1, 2].map(k => Math.min(...pts.map(q => q[k])));
    return argmaxAbs(cross(d1, d2)) + ':' + k3(mn);
  }
  function edgeKey(p, d) { const ax = argmaxAbs(d); const q = d[ax] > 0 ? p : add3(p, d); return ax + ':' + k3(q); }
  function squareEdges(n, p) {
    const [a, b] = [0, 1, 2].filter(k => k !== n);
    return [a + ':' + k3(p), a + ':' + k3(add3(p, AXV[b])), b + ':' + k3(p), b + ':' + k3(add3(p, AXV[a]))];
  }
  function squareCorners(n, p) {
    const [a, b] = [0, 1, 2].filter(k => k !== n);
    return [p, add3(p, AXV[a]), add3(p, AXV[b]), add3(add3(p, AXV[a]), AXV[b])].map(k3);
  }

  function surfaceOf(cubes) {
    const set = new Set(cubes.map(k3)), S = new Map();
    for (const c of cubes) for (let n = 0; n < 3; n++) for (const s of [0, 1]) {
      const nb = c.slice(); nb[n] += s ? 1 : -1;
      if (!set.has(k3(nb))) { const p = c.slice(); p[n] += s; S.set(n + ':' + k3(p), [n, p]); }
    }
    return S;
  }

  function tileGeom(A, u, v) {
    const corner = (a, b) => add3(add3(A, sc3(u, a)), sc3(v, b));
    const squares = [0, 1, 2].map(b => squareKey(corner(0, b), u, v));
    const edges = [];
    for (let b = 0; b < 3; b++) { edges.push([edgeKey(corner(0, b), v), 'L']); edges.push([edgeKey(corner(1, b), v), 'R']); }
    edges.push([edgeKey(corner(0, 0), u), 'L']); edges.push([edgeKey(corner(0, 3), u), 'R']);
    const owned = [1, 2, 3].map(b => k3(corner(1, b)));
    return { A, u, v, squares, edges, owned };
  }

  function tilingProblem(cubes) {
    if (!cubes.length) return { error: 'area', F: 0 };
    const S = surfaceOf(cubes);
    const Ecnt = new Map(), verts = new Set(), vFaces = new Map(), eFaces = new Map();
    for (const [fk, [n, p]] of S) {
      for (const e of squareEdges(n, p)) {
        Ecnt.set(e, (Ecnt.get(e) || 0) + 1);
        let ef = eFaces.get(e); if (!ef) { ef = []; eFaces.set(e, ef); }
        ef.push(fk);
      }
      for (const v of squareCorners(n, p)) {
        verts.add(v);
        let vf = vFaces.get(v); if (!vf) { vf = []; vFaces.set(v, vf); }
        vf.push(fk);
      }
    }
    let nonman = 0; for (const c of Ecnt.values()) if (c > 2) nonman++;
    const F = S.size;
    if (nonman) return { error: 'nonmanifold', F };
    for (const [v, fs] of vFaces) {
      const fset = new Set(fs), seen = new Set([fs[0]]), st = [fs[0]];
      while (st.length) {
        const fk = st.pop(), [n, p] = S.get(fk), [a, b] = [0, 1, 2].filter(k => k !== n);
        const cornerEdges = [
          [a + ':' + k3(p), k3(p), k3(add3(p, AXV[a]))],
          [a + ':' + k3(add3(p, AXV[b])), k3(add3(p, AXV[b])), k3(add3(add3(p, AXV[a]), AXV[b]))],
          [b + ':' + k3(p), k3(p), k3(add3(p, AXV[b]))],
          [b + ':' + k3(add3(p, AXV[a])), k3(add3(p, AXV[a])), k3(add3(add3(p, AXV[a]), AXV[b]))],
        ];
        for (const [ek, u0, u1] of cornerEdges) {
          if (u0 !== v && u1 !== v) continue;
          for (const nb of eFaces.get(ek)) if (fset.has(nb) && !seen.has(nb)) { seen.add(nb); st.push(nb); }
        }
      }
      if (seen.size < fs.length) return { error: 'nonmanifold', F };
    }
    const cset = new Set(cubes.map(k3)), vis = new Set([k3(cubes[0])]), q = [cubes[0]];
    while (q.length) {
      const c = q.pop();
      for (let ax = 0; ax < 3; ax++) for (const d of [-1, 1]) {
        const nb = c.slice(); nb[ax] += d; const k = k3(nb);
        if (cset.has(k) && !vis.has(k)) { vis.add(k); q.push(nb); }
      }
    }
    if (vis.size < cset.size) return { error: 'disconnected', F };
    if (F % 3) return { error: 'area', F };
    const cand = new Map();
    for (const [key, [n, p]] of S) {
      const others = [0, 1, 2].filter(k => k !== n);
      for (const la of others) {
        const ca = others.find(k => k !== la);
        for (const sv of [1, -1]) for (const su of [1, -1]) {
          const v = sc3(AXV[la], sv), u = sc3(AXV[ca], su);
          for (let off = 0; off < 3; off++) {
            const A = [0, 1, 2].map(k => p[k] - off * v[k] - Math.min(u[k], 0) - Math.min(v[k], 0));
            const t = tileGeom(A, u, v);
            if (t.squares[off] !== key) continue;
            if (!t.squares.every(s => S.has(s))) continue;
            t.kind = tileKind(t, S, cset);
            cand.set(k3(A) + '|' + k3(u) + '|' + k3(v), t);
          }
        }
      }
    }
    return { S, Ecnt, verts, tiles: [...cand.values()], F, V: verts.size };
  }

  // Structural character of a placed panel, used to pick the strongest of the possible layouts:
  //  wall: 'wallV' (long side vertical: carries the roof straight down to the ground, no horizontal joint across the
  //        wall to slide on) or 'wallH' (lying on its side);
  //  roof / ceiling (solid below): 'span' (both ends, or both long sides, rest on walls), 'one' (one end or side on
  //        a wall: the rest hangs on finger friction), 'hang' (rests on no wall at all);
  //  underside (solid above): 'base' (on the ground) or 'soffit'.
  // kinds (and structural cost) of an existing layout of one closed shell: cubes + its panels at offset 0
  function layoutKinds(cubes, baseParts) {
    const S = surfaceOf(cubes), cset = new Set(cubes.map(k3)), kinds = {}; let cost = 0;
    for (const p of baseParts) {
      const t = tileGeom([p[6] / 6, p[7] / 6, p[8] / 6], p.slice(0, 3), p.slice(3, 6));
      if (!t.squares.every(sq => S.has(sq))) return null;
      const k = tileKind(t, S, cset); kinds[k] = (kinds[k] || 0) + 1; cost += KIND_COST[k] || 0;
    }
    return { kinds, cost };
  }
  function tileKind(t, S, cset) {
    const n = [0, 1, 2].find(k => !t.u[k] && !t.v[k]);
    if (n !== 2) return t.v[2] ? 'wallV' : 'wallH';
    const ps = t.squares.map(sq => S.get(sq)[1]), z = ps[0][2];
    const below = p => [p[0], p[1], z - 1];
    if (cset.zmin == null) cset.zmin = Math.min(...[...cset].map(k => +k.split(',')[2]));
    if (!cset.has(k3(below(ps[0])))) return z <= cset.zmin ? 'base' : 'soffit';
    const out = (c, d) => !cset.has(k3(add3(c, d)));
    const e0 = out(below(ps[0]), sc3(t.v, -1)), e1 = out(below(ps[2]), t.v);
    const s0 = ps.every(p => out(below(p), sc3(t.u, -1))), s1 = ps.every(p => out(below(p), t.u));
    if ((e0 && e1) || (s0 && s1)) return 'span';
    return e0 || e1 || s0 || s1 ? 'one' : 'hang';
  }

  // relax: allow a corner cube (lattice vertex) to be claimed by more than one panel, i.e. panels overlap there;
  // the number of such overlaps is minimised (exact layouts have none)
  const KIND_COST = { wallV: 0, wallH: 1, span: 0, one: 2, hang: 3, base: 0, soffit: 0 };
  function tilingLP(prob, seed, relax, optimize) {
    const { S, Ecnt, verts, tiles } = prob;
    const sqRows = new Map([...S.keys()].map(k => [k, []]));
    const eRows = new Map(); for (const [e, c] of Ecnt) if (c === 2) eRows.set(e, []);
    const vRows = new Map([...verts].map(v => [v, []]));
    let r = seed || 1;
    const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
    const obj = [];
    tiles.forEach((t, k) => {
      t.squares.forEach(s => sqRows.get(s).push([1, k]));
      t.edges.forEach(([e, typ]) => { const R = eRows.get(e); if (R) R.push([typ === 'R' ? 1 : -1, k]); });
      t.owned.forEach(o => { const R = vRows.get(o); if (R) R.push([1, k]); });
      obj.push([1 + (optimize ? KIND_COST[t.kind] || 0 : 0) + rnd() * 1e-3, k]);
    });
    const slack = [];
    const term = (L) => { let s = '', n = 0; for (const [c, k] of L) { s += (c >= 0 ? ' + ' : ' - ') + Math.abs(c) + ' t' + k; if (++n % 10 === 0) s += '\n  '; } return s; };
    const vList = [...vRows.values()].filter(L => L.length > 1);
    const objS = term(obj.map(([c, k]) => [+c.toFixed(6), k])) + (relax ? vList.map((_, i) => ' + 1000 o' + i + (i % 10 === 9 ? '\n  ' : '')).join('') : '');
    const lines = ['Minimize', ' obj:' + objS, 'Subject To'];
    let i = 0;
    for (const L of sqRows.values()) lines.push(' s' + (i++) + ':' + term(L) + ' = 1');
    i = 0; for (const L of eRows.values()) if (L.length) lines.push(' e' + (i++) + ':' + term(L) + ' = 0');
    i = 0; for (const L of vList) { lines.push(' v' + i + ':' + term(L) + (relax ? ' - o' + i : '') + ' <= 1'); i++; }
    if (relax) { lines.push('Bounds'); vList.forEach((_, i) => lines.push(' 0 <= o' + i + ' <= 3')); }
    lines.push('Binary'); let s = ''; tiles.forEach((t, k) => { s += ' t' + k; if (k % 20 === 19) s += '\n'; }); lines.push(s);
    if (relax) { lines.push('General'); let g = ''; vList.forEach((_, i) => { g += ' o' + i; if (i % 20 === 19) g += '\n'; }); lines.push(g); }
    lines.push('End');
    return lines.join('\n');
  }

  function tileToPart(t, body) {
    return [...t.u, ...t.v, 6 * t.A[0], 6 * t.A[1], 6 * t.A[2], body || 0, 0, 0, 0];
  }

  // ------------------------------------------------------------------ storeys
  // A tall shell can be divided into storeys at every third lattice level above its lowest block.  Each storey is laid
  // out as its own closed shell; where a storey stands on the one below, its floor panels are left out and its walls
  // stand directly on the roof of the storey below, which is thus one panel that is the ceiling below and the floor
  // above (never two layers stacked).  Storey s is lifted by s thicknesses (part offset), since the panels are rigid.
  // part[13] = 1 marks such a shared ceiling / floor panel.
  function storeyLevels(cubes, floors) {
    const out = [];
    if (!(floors > 1) || !cubes.length) return out;
    const set = new Set(cubes.map(k3)), z0 = Math.min(...cubes.map(c => c[2])), z1 = Math.max(...cubes.map(c => c[2]));
    for (let L = z0 + 3; L <= z1 && out.length < floors - 1; L += 3)
      if (cubes.some(c => c[2] === L - 1 && set.has(k3([c[0], c[1], L])))) out.push(L);
    return out;
  }
  function storeySplit(cubes, floors) {
    const levels = storeyLevels(cubes, floors), set = new Set(cubes.map(k3));
    const sOf = z => { let s = 0; while (s < levels.length && z >= levels[s]) s++; return s; };
    const iface = [];
    for (const L of levels) for (const c of cubes) if (c[2] === L - 1 && set.has(k3([c[0], c[1], L]))) iface.push([c[0], c[1], L]);
    const units = [], seen = new Set();
    const sorted = cubes.slice().sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
    for (const c of sorted) {
      if (seen.has(k3(c))) continue;
      const s = sOf(c[2]), comp = [], st = [c]; seen.add(k3(c));
      while (st.length) {
        const q = st.pop(); comp.push(q);
        for (let ax = 0; ax < 3; ax++) for (const d of [-1, 1]) {
          const nb = q.slice(); nb[ax] += d; const k = k3(nb);
          if (set.has(k) && !seen.has(k) && sOf(nb[2]) === s) { seen.add(k); st.push(nb); }
        }
      }
      units.push({ s, cubes: comp });
    }
    units.sort((a, b) => a.s - b.s);
    return { levels, iface, units };
  }
  const hSquares = p => tileGeom([p[6] / 6, p[7] / 6, p[8] / 6], p.slice(0, 3), p.slice(3, 6)).squares
    .map(sq => { const [n, r] = sq.split(':'); return n === '2' ? r.split(',').map(Number) : null; });
  // partsPer[i]: offset-0 layout of split.units[i]  ->  the body's panels (offset 0 for the body)
  function joinStoreys(cubes, split, partsPer) {
    const set = new Set(cubes.map(k3)), keep = [], upperFloor = new Set();
    split.units.forEach((u, i) => {
      const L = u.s > 0 ? split.levels[u.s - 1] : null;
      for (const p of partsPer[i]) {
        const q = hSquares(p);
        if (L != null && q.every(c => c && c[2] === L && set.has(k3([c[0], c[1], L - 1])))) continue;   // floor on the storey below: left out
        if (L != null) q.forEach(c => { if (c && c[2] === L) upperFloor.add(k3(c)); });
        keep.push([p, u.s, q]);
      }
    });
    // upper storeys first: where an upper wall's bottom edge takes the same cell as the panels below, the later panel
    // (the shared panel or a lower wall) keeps it — the upper wall is the one notched there
    keep.sort((x, y) => y[1] - x[1]);
    return keep.map(([p, s, q]) => {
      const L = split.levels[s];
      const shared = L != null && q.some(c => c && c[2] === L && set.has(k3(c)) && !upperFloor.has(k3(c)));
      const r = [...p.slice(0, 8), p[8], p[9] || 0, 0, 0, 0];   // not lifted: the upper walls reach into the shared panel's layer, like a corner of one box
      if (shared) r.push(1);
      return r;
    });
  }

  // storeys: for each panel that is the ceiling below and the floor above, its squares [x, y, L] that really have
  // a storey on both sides (the part of the panel the upper storey stands on); null for the other panels
  function sharedSquares(parts) {
    const ids = [...new Set(parts.map(p => p[9] || 0))].sort((a, b) => a - b), bodies = partsToBodies(parts), sets = new Map();
    ids.forEach((id, i) => sets.set(id, new Set(bodies[i].cubes.map(k3))));
    return parts.map(p => {
      if (p[13] !== 1) return null;
      const set = sets.get(p[9] || 0), o = partOff(p);
      return tileGeom([0, 1, 2].map(k => (p[6 + k] - o[k]) / 6), p.slice(0, 3), p.slice(3, 6)).squares
        .map(sq => { const [n, r] = sq.split(':'); return n === '2' ? r.split(',').map(Number) : null; })
        .filter(c => c && set.has(k3(c)) && set.has(k3([c[0], c[1], c[2] - 1])));
    });
  }

  // panels of one closed body -> its 600-grid blocks (inverse of tiling), offset = cell shift
  // (storeys: each panel keeps its own lift above the body offset, the smallest offset of the body's panels)
  function partsToBodies(parts) {
    const groups = new Map();
    parts.forEach(p => { const b = p[9] || 0; if (!groups.has(b)) groups.set(b, []); groups.get(b).push(p); });
    const out = [];
    for (const [b, ps] of [...groups.entries()].sort((x, y) => x[0] - y[0])) {
      const offs = ps.map(partOff), off = [0, 1, 2].map(k => Math.min(...offs.map(o => o[k])));
      const zsq = new Map();   // "x,y" -> [z...] of horizontal squares
      const base = [], hs = [];
      ps.forEach((p, i) => {
        const o = offs[i], A = [0, 1, 2].map(k => (p[6 + k] - o[k]) / 6);
        const t = tileGeom(A, p.slice(0, 3), p.slice(3, 6));
        for (const sq of t.squares) {
          const [n, rest] = sq.split(':'); if (n !== '2') continue;
          hs.push([rest, p[13] === 1]);
        }
        const r = [...p.slice(0, 6), p[6] - off[0], p[7] - off[1], p[8] - off[2], 0, o[0] - off[0], o[1] - off[1], o[2] - off[2]];
        if (p[13] === 1) r.push(1);
        base.push(r);
      });
      const cnt = new Map(); hs.forEach(([r]) => cnt.set(r, (cnt.get(r) || 0) + 1));
      for (const [rest, shared] of hs) {
        const [x, y, z] = rest.split(',').map(Number), k = x + ',' + y;
        if (!zsq.has(k)) zsq.set(k, []);
        zsq.get(k).push(z);
        if (shared && cnt.get(rest) === 1) zsq.get(k).push(z);     // ceiling below and floor above in one panel
      }
      const cubes = [];
      for (const [k, zs] of zsq) {
        const [x, y] = k.split(',').map(Number); zs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < zs.length; i += 2) for (let z = zs[i]; z < zs[i + 1]; z++) cubes.push([x, y, z]);
      }
      out.push({ cubes, off, parts: base });
    }
    return out;
  }

  // shift bodies (by whole cells) so that no two share a cell; locked bodies keep their offset
  function resolveOffsets(bodies, locked) {
    const cellsOf = (b, off) => { const S = []; for (const p of b.parts) for (const c of partCells(p)) S.push(ck(c[0] + off[0], c[1] + off[1], c[2] + off[2])); return S; };
    const offs = bodies.map(b => b.off.slice());
    const occ = new Map();
    const place = (i) => cellsOf(bodies[i], offs[i]).forEach(k => occ.set(k, (occ.get(k) || 0) + 1));
    const order = bodies.map((_, i) => i).sort((x, y) => (locked[y] ? 1 : 0) - (locked[x] ? 1 : 0));
    let ok = true;
    for (const i of order) {
      const clash = off => cellsOf(bodies[i], off).some(k => occ.has(k));
      if (clash(offs[i])) {
        if (locked[i]) { ok = false; place(i); continue; }
        let best = null;
        for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) for (let dz = -3; dz <= 3; dz++) {
          const o = [offs[i][0] + dx, offs[i][1] + dy, offs[i][2] + dz], cost = Math.abs(dx) + Math.abs(dy) + Math.abs(dz) + (dz < 0 ? 0.5 : 0);
          if (best && cost >= best[1]) continue;
          if (!clash(o)) best = [o, cost];
        }
        if (best) offs[i] = best[0]; else ok = false;
      }
      place(i);
    }
    return { ok, offs };
  }

  // optimize: search for the structurally best layout (KIND_COST) instead of stopping at the first one found
  function solveTiling(highs, cubes, timeLimit, relax, optimize) {
    const prob = tilingProblem(cubes);
    if (prob.error) return { ok: false, reason: prob.error, F: prob.F };
    if (!prob.tiles.length) return { ok: false, reason: 'infeasible', F: prob.F };
    const lp = tilingLP(prob, 7, relax, optimize);
    let sol;
    try { sol = highs.solve(lp, { time_limit: timeLimit || 30, mip_rel_gap: relax || optimize ? 1e-4 : 1 }); }
    catch (e) { return { ok: false, reason: 'error', msg: String(e) }; }
    if (sol.Status === 'Infeasible') return { ok: false, reason: 'infeasible', F: prob.F };
    const chosen = prob.tiles.filter((t, k) => sol.Columns['t' + k] && sol.Columns['t' + k].Primal > 0.5);
    if (sol.Status !== 'Optimal' && chosen.length * 3 !== prob.F) return { ok: false, reason: 'timeout', F: prob.F };
    const own = new Map(); chosen.forEach(t => t.owned.forEach(o => own.set(o, (own.get(o) || 0) + 1)));
    const overlaps = [...own.entries()].filter(([, c]) => c > 1).map(([o]) => o.split(',').map(Number));
    const kinds = {}; chosen.forEach(t => { kinds[t.kind] = (kinds[t.kind] || 0) + 1; });
    return { ok: true, parts: chosen.map(t => tileToPart(t, 0)), F: prob.F, holes: prob.V - prob.F, overlaps, relaxed: !!relax, optimized: !!optimize, optimal: sol.Status === 'Optimal', kinds };
  }

  // the pieces cut off a panel type, as few rectangles as possible, in half cells of the panel's own axes:
  // {u0,u1,v0,v1, w: 2 through the whole thickness | 0 / 1 only that half of it}
  function trimRects(keep) {
    const g = new Map(), out = [];                // "u,v" -> which halves are gone (1 | 2)
    for (const [q, m] of keep) { const [i, j] = PART[q]; for (let hu = 0; hu < 2; hu++) for (let hv = 0; hv < 2; hv++) { const x = (m >> (hu + 2 * hv) & 1 ? 0 : 1) | (m >> (hu + 2 * hv + 4) & 1 ? 0 : 2); if (x) g.set((2 * i + hu) + ',' + (2 * j + hv), x); } }
    for (const want of [3, 1, 2]) {
      const has = (u, v) => g.get(u + ',' + v) === want;
      for (;;) {
        let best = null;
        for (const [k, x] of g) { if (x !== want) continue; const [u, v] = k.split(',').map(Number); if (has(u - 1, v) || has(u, v - 1)) continue;
          let a = 1; while (has(u + a, v)) a++; let b = 1; while ([...Array(a).keys()].every(d => has(u + d, v + b))) b++;
          let b2 = 1; while (has(u, v + b2)) b2++; let a2 = 1; while ([...Array(b2).keys()].every(d => has(u + a2, v + d))) a2++;
          for (const [A, B] of [[a, b], [a2, b2]]) if (!best || A * B > best[0]) best = [A * B, u, v, A, B]; }
        if (!best) break;
        const [, u, v, A, B] = best; for (let x = 0; x < A; x++) for (let y = 0; y < B; y++) g.delete((u + x) + ',' + (v + y));
        out.push({ u0: u, u1: u + A, v0: v, v1: v + B, w: want === 3 ? 2 : want === 1 ? 0 : 1 });
      }
    }
    return out.sort((x, y) => x.v0 - y.v0 || x.u0 - y.u0);
  }
  // half-cell index -> mm along a panel or a body (offset o in thicknesses)
  const halfX = (M, h, o) => { const c = Math.floor(h / 2); return h & 1 ? (realX(M, c, o || 0) + realX(M, c + 1, o || 0)) / 2 : realX(M, c, o || 0); };

  // ------------------------------------------------------------------ layouts that need the fewest special panels
  // number of different places where panels have to be trimmed (a lower bound for the number of new panel types)
  function overlapPatterns(parts) {
    const at = new Map();
    for (const b of overlapBlocks(parts)) b.ps.forEach((pi, i) => { if (!at.has(pi)) at.set(pi, []); b.cells.forEach(c => at.get(pi).push(c.qs[i])); });
    return { n: new Set([...at.values()].map(a => a.sort((x, y) => x - y).join())).size, trimmed: at.size };
  }
  // equally strong layouts of the same shell: re-solve with other tie-breaking weights
  function layoutVariants(highs, cubes, first, relax, until, max) {
    const prob = tilingProblem(cubes), key = ps => ps.map(p => p.slice(0, 9).join()).sort().join(';'), out = [first], seen = new Set([key(first)]);
    if (prob.error) return out;
    const costOf = ps => { const m = new Map(prob.tiles.map(t => [tileToPart(t, 0).slice(0, 9).join(), t])); return ps.reduce((s, p) => { const t = m.get(p.slice(0, 9).join()); return s + (t ? KIND_COST[t.kind] || 0 : 0); }, 0); };
    const c0 = costOf(first), o0 = relax ? overlapBlocks(first).length : 0; let dry = 0;
    for (let i = 1; i <= 60 && out.length < max && dry < 14 && Date.now() < until; i++) {
      const t0 = Date.now(); let sol;
      try { sol = highs.solve(tilingLP(prob, i * 7919, relax, true), { time_limit: 5, mip_rel_gap: 1e-4 }); } catch (e) { break; }
      if (sol.Status !== 'Optimal') break;
      const ps = prob.tiles.filter((t, k) => sol.Columns['t' + k] && sol.Columns['t' + k].Primal > 0.5).map(t => tileToPart(t, 0)), k = key(ps);
      if (seen.has(k) || costOf(ps) > c0 || (relax && overlapBlocks(ps).length > o0)) dry++; else { seen.add(k); out.push(ps); dry = 0; }
      if (Date.now() - t0 > 2500) break;
    }
    return out;
  }
  // partsPer[i] = a layout of split unit i -> the layouts, equally strong, that together need the fewest new panel types
  function fewestTypes(highs, cubes, floors, partsPer, relaxed, budget) {
    const split = storeySplit(cubes, floors), U = split.units, T0 = Date.now(), B = budget || 6000;
    const join = pp => split.levels.length ? joinStoreys(cubes, Object.assign({}, split, { units: U.slice(0, pp.length) }), pp) : pp[0];
    const base = overlapPatterns(join(partsPer));
    if (!base.n || (U.length === 1 && base.n < 2)) return { cands: [{ partsPer, n: base.n }], before: base.n };
    const cap = U.length > 1 ? 24 : 40, memo = new Map(), vars = U.map((u, i) => {
      // storeys of the same shape share their variants (moved to their place)
      const lo = [0, 1, 2].map(k => Math.min(...u.cubes.map(c => c[k]))), sh = u.cubes.map(c => k3(c.map((x, k) => x - lo[k]))).sort().join(';');
      const mv = (ps, s) => ps.map(p => [...p.slice(0, 6), p[6] + 6 * s * lo[0], p[7] + 6 * s * lo[1], p[8] + 6 * s * lo[2], ...p.slice(9)]);
      if (!memo.has(sh)) memo.set(sh, layoutVariants(highs, u.cubes, partsPer[i], relaxed && relaxed[i], T0 + B * 0.5 * (memo.size + 1) / U.length, cap).map(ps => mv(ps, -1)));
      return memo.get(sh).map(ps => mv(ps, 1));
    });
    const score = pp => { const o = overlapPatterns(join(pp)); return o.n * 1000 + o.trimmed; };
    // storey by storey, keeping the combinations whose panels overlap in the fewest different ways (all of those that tie)
    let beam = vars[0].map(v => [U.length === 1 ? score([v]) : 0, [v]]);
    for (let i = 1; i < U.length; i++) {
      const next = [], until = T0 + B * (0.5 + 0.3 * i / (U.length - 1)), W = i === U.length - 1 ? 400 : 24;
      search: for (const v of vars[i]) for (const [, pp] of beam) { if (Date.now() > until && next.length) break search; const q = [...pp, v]; next.push([score(q), q]); }
      beam = next.sort((a, b) => a[0] - b[0]).slice(0, W);
    }
    // a quick plan of each, then the full plan of the most promising
    const quick = pp => { const pl = planOf(join(pp), 2); return pl ? pl.types.length * 1000 + pl.cost : 0; };
    const top = []; for (const [, pp] of beam.sort((a, b) => a[0] - b[0])) { if (top.length > 7 && Date.now() - T0 > B * 0.9) break; top.push([quick(pp), pp]); }
    const looked = top.length; top.sort((a, b) => a[0] - b[0]); top.length = Math.min(top.length, 12);
    // cands[0] = the layout we started from; then the others, fewest new panel types first (the caller compares their sag)
    const rate = pp => { const pl = cutPlan(join(pp)); return { partsPer: pp, n: pl ? pl.types.length : 0, cost: pl ? pl.cost : 0 }; };
    const c0 = rate(partsPer), rest = top.map(t => rate(t[1])).filter(c => c.n < c0.n || (c.n === c0.n && c.cost < c0.cost - 0.5)).sort((a, b) => a.n - b.n || a.cost - b.cost).slice(0, 9);
    return { cands: [c0, ...rest], looked, before: c0.n, variants: vars.map(v => v.length), ms: Date.now() - T0 };
  }

  const API = { overlapBlocks, cutPlan, partBoxes, partAxes, halfCells, halfX, trimRects, overlapPatterns, fewestTypes, PROFILE, PART, partCells, Metric, partOff, realX, realOverlap, needsRefined, partsToBodies, resolveOffsets, tileGeom, assemblyOrder, contactModel, capacityLP, solveCapacity,
    tilingProblem, tilingLP, solveTiling, surfaceOf, cross, tileKind, KIND_COST, layoutKinds, storeyLevels, storeySplit, joinStoreys, sharedSquares };
  root.FH = API;
  if (typeof module === 'object' && module.exports) module.exports = API;

  // ------------------------------------------------------------------ worker entry
  if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
    let highsP = null; const modelMemo = { k: null, m: null };
    const getHighs = () => {
      if (!highsP) {
        highsP = new Promise((res, rej) => {
          try { importScripts('vendor/highs.js'); }
          catch (e) { try { importScripts('https://cdn.jsdelivr.net/npm/highs@1.8.0/build/highs.js'); } catch (e2) { rej(e2); return; } }
          const local = typeof Module === 'function';
          Module({ locateFile: f => 'vendor/' + f }).then(res).catch(() =>
            Module({ locateFile: f => 'https://cdn.jsdelivr.net/npm/highs@1.8.0/build/' + f }).then(res).catch(rej));
        });
      }
      return highsP;
    };
    // earthquake time history (DEM, dyn.js) — frames are streamed back in batches
    const decodeI16 = b64 => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Int16Array(u.buffer); };
    function runQuake(msg) {
      if (!root.FHD) importScripts('dyn.js');
      if (!root.FH_RECORDS) importScripts('records.js');
      const M = Metric(msg.panel[0], msg.panel[1]);
      // quick (preliminary) analysis, meant to finish in seconds: contacts 1/10 as stiff (about 3× the time step), a time
      // step of 0.8 instead of 0.5 of the stability limit, the first 12 s of the record (its peak is at 5.6 s), and no
      // motion computed after a collapse. On 7 checked cases: 6 same grades, 1 one grade worse (pessimistic), about 15×
      // faster than the full run (verify/convergence_2026-12-17, results5.jsonl).
      const PRE = msg.prelim ? { dtFactor: 0.8, dur: 12, kScale: 0.1 } : null;
      const model = root.FHD.buildModel(msg.parts, M, { mu: msg.mu, mat: msg.mat, sub: msg.sub || 0, dtFactor: PRE ? PRE.dtFactor : undefined, kScale: PRE ? PRE.kScale : undefined });
      const raw = root.FH_RECORDS.find(r => r.key === msg.rec);
      const rec = Object.assign({}, raw, { ns: decodeI16(raw.ns), ew: decodeI16(raw.ew), ud: decodeI16(raw.ud) });
      const ground = root.FHD.groundFn(rec, msg.I, msg.angle || 0, true);
      root.postMessage({ id: msg.id, type: 'progress', kind: 'init', com: Array.from(model.com), n: model.n, nc: model.nc, dur: PRE ? Math.min(rec.dur, PRE.dur) : rec.dur, dt: model.dt,
        mass: Array.from(model.mass).reduce((a, b) => a + b, 0) });
      let bt = [], bf = [], br = [];
      const flush = () => {
        if (!bt.length) return;
        const n7 = bf[0].length, F = new Float32Array(bf.length * n7), R = new Uint8Array(br.length * model.n);
        bf.forEach((f, i) => F.set(f, i * n7)); br.forEach((r, i) => R.set(r, i * model.n));
        root.postMessage({ id: msg.id, type: 'progress', kind: 'frames', t: bt, f: F, rel: R }, [F.buffer, R.buffer]);
        bt = []; bf = []; br = [];
      };
      const r = root.FHD.simulate(model, ground, PRE ? Math.min(rec.dur, PRE.dur) : rec.dur, { muG: msg.muG, fps: 25, runToEnd: !msg.noFrames && !PRE,
        onFrame: msg.noFrames ? null : (t, f, rel) => { bt.push(t); bf.push(f); br.push(Uint8Array.from(rel, x => Math.min(255, Math.round(x * 1000)))); if (bt.length >= 12) flush(); },
        onProgress: p => root.postMessage({ id: msg.id, type: 'progress', kind: 'p', p }) });
      flush();
      const out = { joint: r.maxJoint * 1000, res: r.resJoint * 1000, slide: r.maxSlide * 1000, uplift: r.maxUplift * 1000, press: r.maxPress / 1e6,
        tCollapse: r.tCollapse, grade: root.FHD.grade(r), settle: r.settleJoint * 1000, crush: r.maxCrush * 1000, screws: r.screwsBroken, screwsTotal: r.screwsTotal, rel: Array.from(r.maxRel, x => Math.min(255, Math.round(x * 1000))) };
      root.postMessage({ id: msg.id, type: 'quake', result: out });
    }
    root.onmessage = async (ev) => {
      const msg = ev.data;
      if (msg.type === 'quake') { try { runQuake(msg); } catch (e) { root.postMessage({ id: msg.id, type: 'error', error: String(e && e.message || e) }); } return; }
      try {
        const highs = await getHighs();
        if (msg.type === 'tile') {
          const r = solveTiling(highs, msg.cubes, msg.timeLimit, msg.relax, msg.optimize);
          root.postMessage({ id: msg.id, type: 'tile', result: r });
        } else if (msg.type === 'settle') {          // sag of the finished shell under its own weight (mm)
          if (!root.FHD) importScripts('dyn.js');
          const r = root.FHD.simulate(root.FHD.buildModel(msg.parts, Metric(msg.panel[0], msg.panel[1]), {}), () => [0, 0, 0], 1.2, { muG: 0.4, fps: 5 });
          root.postMessage({ id: msg.id, type: 'settle', result: { mm: r.settleJoint * 1000, grade: root.FHD.settleGrade(r) } });
        } else if (msg.type === 'fewest') {
          root.postMessage({ id: msg.id, type: 'fewest', result: fewestTypes(highs, msg.cubes, msg.floors, msg.partsPer, msg.relaxed, msg.budget) });
        } else if (msg.type === 'analyze') {
          const mk = msg.sig ? msg.sig + '|' + msg.panel.join('_') : null;      // the analysis sends one direction per call: build the model once
          let model = mk && modelMemo.k === mk ? modelMemo.m : null;
          if (!model) { model = contactModel(msg.parts, Metric(msg.panel[0], msg.panel[1])); if (mk) { modelMemo.k = mk; modelMemo.m = model; } }
          const out = {};
          for (const d of msg.dirs) {
            out[d] = solveCapacity(highs, model, msg.mu, msg.muGround, d);
            root.postMessage({ id: msg.id, type: 'progress', done: Object.keys(out).length, total: msg.dirs.length, dir: d, res: out[d] });
          }
          root.postMessage({ id: msg.id, type: 'analyze', result: out });
        }
      } catch (e) {
        root.postMessage({ id: msg.id, type: 'error', error: String(e && e.message || e) });
      }
    };
  }
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this);
