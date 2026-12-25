/* FitHouse — construction sequence.
   Builds the assembly order forward, the way a crew would place panels on site:
   - every panel must be insertable: it slides in along one axis without hitting a panel already placed
     (the reverse of a collision-free disassembly);
   - the choice never makes a remaining panel impossible to insert later (one-step look-ahead on blocked directions);
   - among insertable panels, prefer, in this order of weight:
       1. resting on the ground or on a panel already placed (no temporary shoring);
       2. low work height (build bottom-up, less work at height);
       3. wall panels that lock into a panel already placed at right angles (no temporary bracing);
       4. lowering from above (crane / by hand), then sliding sideways; pushing up from below last;
       5. close to the previous panel (short moves, continuous work front).
   Works in the page and in Node. */
(function (root) {
  'use strict';
  const FH = root.FH || (typeof require === 'function' ? require('./engine.js') : null);
  const ck = (x, y, z) => ((x + 1024) * 2048 + (y + 1024)) * 2048 + (z + 1024);

  function constructionOrder(parts, M, opts) {
    return sequence(parts, M, opts);
  }
  function sequence(parts, M, opts) {
    opts = opts || {};
    // panels trimmed where they overlapped (FH.cutPlan) are followed in half cells, exactly as they are cut
    const plan = FH.cutPlan ? FH.cutPlan(parts) : null, H = plan ? 2 : 1;
    const n = parts.length, rawCells = plan ? parts.map((_, p) => FH.halfCells(parts, p)) : parts.map(FH.partCells);
    const owner = new Map(); let zmin = 1e9;
    rawCells.forEach((cs, p) => cs.forEach(c => { owner.set(ck(c[0], c[1], c[2]), p); if (c[2] < zmin) zmin = c[2]; }));
    // for relaxed layouts with shared overlap corners, assign each shared cell to its owning panel
    const cells = rawCells.map((cs, p) => {
      const f = cs.filter(c => owner.get(ck(c[0], c[1], c[2])) === p);
      return f.length ? f : cs;
    });
    // contact topology
    const below = parts.map(() => new Set()), touch = parts.map(() => new Set()), onGround = new Uint8Array(n);
    cells.forEach((cs, p) => cs.forEach(c => {
      if (c[2] === zmin) onGround[p] = 1;
      const q = owner.get(ck(c[0], c[1], c[2] - 1)); if (q !== undefined && q !== p) below[p].add(q);
      for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
        const d = c.slice(); d[ax] += s; const r = owner.get(ck(d[0], d[1], d[2])); if (r !== undefined && r !== p) touch[p].add(r);
      }
    }));
    const normalAx = parts.map(p => { const w = FH.cross(p.slice(0, 3), p.slice(3, 6)); return w[0] ? 0 : w[1] ? 1 : 2; });
    // blockers[d][p]: panels in the way when p translates along direction d (d = 2*axis + (0:-, 1:+))
    const blockers = [];
    for (let d = 0; d < 6; d++) { blockers.push([]); for (let p = 0; p < n; p++) blockers[d].push(new Set()); }
    // trimmed walls that reach into the roof they stand on: that roof does not stop them sideways while they are held
    // raised by the depth of the cut (the walls of the storey go together raised, then come down in one go)
    const soft = plan && parts.some(p => p[13] === 1) ? blockers.map(L => L.map(() => new Set())) : null, zr = plan ? cells.map(cs => cs.reduce((r, c) => [Math.min(r[0], c[2]), Math.max(r[1], c[2])], [1e9, -1e9])) : null;
    const stands = (p, q) => normalAx[p] !== 2 && normalAx[q] === 2 && zr[p][0] >= zr[q][0] && zr[p][0] <= zr[q][1] && zr[p][1] > zr[q][1];
    const block = (d, p, q) => { if (soft && d < 4 && (stands(p, q) || stands(q, p))) soft[d][p].add(q); else blockers[d][p].add(q); };
    // a panel goes in by a straight move along one axis over a working distance D (one grid module, about 0.76 m):
    // p is blocked in a direction if another panel occupies a cell within D ahead of one of p's cells on the same line
    const D = ((opts && opts.sweep) || 6) * H;
    for (let ax = 0; ax < 3; ax++) {
      const lines = new Map();
      cells.forEach((cs, p) => {
        for (const c of cs) {
          const key = ax === 0 ? c[1] * 4096 + c[2] : ax === 1 ? c[0] * 4096 + c[2] : c[0] * 4096 + c[1];
          let L = lines.get(key); if (!L) { L = []; lines.set(key, L); }
          L.push([c[ax], p]);
        }
      });
      for (const L of lines.values()) {
        if (L.length < 2) continue;
        L.sort((x, y) => x[0] - y[0]);
        for (let i = 0; i < L.length; i++) {
          const [v, p] = L[i];
          for (let j = i + 1; j < L.length && L[j][0] <= v + D; j++) if (L[j][1] !== p) block(2 * ax + 1, p, L[j][1]);
          for (let j = i - 1; j >= 0 && L[j][0] >= v - D; j--) if (L[j][1] !== p) block(2 * ax, p, L[j][1]);
        }
      }
    }
    // blocks[p] = [(q, d)] : placing p closes direction d of q
    const blocks = parts.map(() => []);
    for (let d = 0; d < 6; d++) for (let q = 0; q < n; q++) for (const p of blockers[d][q]) blocks[p].push(q * 6 + d);
    // total blockers per (panel, direction)
    const tot = new Int32Array(6 * n);
    for (let d = 0; d < 6; d++) for (let q = 0; q < n; q++) tot[q * 6 + d] = blockers[d][q].size;
    // the ground itself: a panel resting on the ground cannot be pushed up into place from below
    const groundBlk = new Uint8Array(6 * n); for (let q = 0; q < n; q++) if (onGround[q]) { groundBlk[q * 6 + 4] = 1; tot[q * 6 + 4] += 1; }
    // can every panel in R still be slid in (in some order) once the panels outside R are fixed?
    // = can R be removed one by one from the complete assembly (greedy removal is exact: removing never blocks)
    function completable(inR) {
      const c = Int32Array.from(tot), gone = new Uint8Array(n), queue = [];
      let left = 0;
      for (let q = 0; q < n; q++) if (inR[q]) { left++; for (let d = 0; d < 6; d++) if (c[q * 6 + d] === 0) { queue.push(q); break; } }
      const queued = new Uint8Array(n); queue.forEach(q => { queued[q] = 1; });
      while (queue.length) {
        const r = queue.pop(); gone[r] = 1; left--;
        for (const qd of blocks[r]) { if (--c[qd] === 0) { const q = (qd / 6) | 0; if (inR[q] && !queued[q]) { queued[q] = 1; queue.push(q); } } }
      }
      return { ok: left === 0, gone };
    }
    const com = cells.map(cs => { const s = [0, 0, 0]; cs.forEach(c => { for (let k = 0; k < 3; k++) s[k] += c[k] + 0.5; }); return s.map(x => x / cs.length); });
    const zlo = cells.map(cs => Math.min(...cs.map(c => c[2])));
    const zhi = cells.map(cs => Math.max(...cs.map(c => c[2])));
    // basic site sequence, storey by storey: floor -> walls -> ceiling (= floor of the storey above) -> walls ...
    // horizontal panels sit on level heights; a wall belongs to the storey whose floor level is the highest level <= its base
    const levels = [...new Set(parts.map((_, p) => normalAx[p] === 2 ? zlo[p] : null).filter(x => x !== null))].sort((a, b) => a - b);
    const lvIdx = z => { let k = 0; while (k < levels.length && levels[k] <= z) k++; return k; };
    const phase = parts.map((_, p) => normalAx[p] === 2 ? 2 * lvIdx(zlo[p]) : 2 * lvIdx(zlo[p]) + 1);
    // role for display: 0 floor, 1 wall, 2 ceiling, 3 ceiling that is also the floor of the storey above
    const maxPh = Math.max(...phase);
    const role = parts.map((_, p) => {
      if (normalAx[p] !== 2) return 1;
      let up = false, dn = false;
      for (const q of touch[p]) if (normalAx[q] !== 2) { if (zlo[q] >= zlo[p]) up = true; if (zhi[q] <= zlo[p]) dn = true; }
      return up && dn ? 3 : dn ? 2 : up ? 0 : (onGround[p] ? 0 : 2);
    });
    // floors (horizontal panels that walls stand on) are never pushed up from below: that would mean lifting the building
    const isFloor = parts.map((_, p) => role[p] === 0 || role[p] === 3);
    // (allowed only where the joints leave no other way; every such floor counts as an exception and is minimised first)
    // floor first: every floor goes in before the walls standing on it
    const floorsUnder = parts.map(() => []);
    for (let p = 0; p < n; p++) if (isFloor[p]) for (const q of touch[p]) if (normalAx[q] !== 2 && zlo[q] >= zlo[p]) floorsUnder[q].push(p);
    const cellM = (M ? M.a / 6000 : 0.1) / H;              // metres per cell (approx.)
    // panels never supported from below, even when finished (ceilings / soffits held by friction only)
    const reach = new Uint8Array(n), stack = [];
    for (let p = 0; p < n; p++) if (onGround[p]) { reach[p] = 1; stack.push(p); }
    const aboveL = parts.map(() => []); for (let p = 0; p < n; p++) for (const q of below[p]) aboveL[q].push(p);
    while (stack.length) { const q = stack.pop(); for (const p of aboveL[q]) if (!reach[p]) { reach[p] = 1; stack.push(p); } }
    const byZ = [...Array(n).keys()].sort((a, b) => zlo[a] - zlo[b]);
    // full evaluation of a complete sequence
    function evaluate(order) {
      const cnt = new Int32Array(6 * n), placed = new Uint8Array(n), info = [];
      let blocked = 0, shoring = 0, bracing = 0, below4 = 0, cost = 0, last = null, zp = 0, viol = 0, gviol = 0, phMax = -1, flate = 0, fbelow = 0;
      for (let i = 0; i < order.length; i++) {
        const p = order[i];
        while (zp < n && placed[byZ[zp]]) zp++;
        let outOfPhase = false;                           // goes in after a touching panel of a later phase (e.g. a wall after the ceiling above it)
        for (const q of touch[p]) if (placed[q] && phase[q] > phase[p]) { outOfPhase = true; break; }
        if (phase[p] < phMax) gviol++;
        const hmin = zp < n ? zlo[byZ[zp]] : zlo[p];
        let dirCost = 9, dir = -1, lift = false;
        for (let d = 0; d < 6; d++) if (cnt[p * 6 + d] === 0 && !groundBlk[p * 6 + d]) { let c = d === 5 ? 0 : d === 4 ? 3 : 1, up = false; if (soft) for (const q of soft[d][p]) if (placed[q]) { up = true; c += 1; break; } if (c < dirCost) { dirCost = c; dir = d; lift = up; } }
        let supported = onGround[p] === 1; if (!supported) for (const q of below[p]) if (placed[q]) { supported = true; break; }
        const first = i === 0;
        let braced = normalAx[p] === 2 || first, tied = first;
        for (const q of touch[p]) if (placed[q]) { tied = true; if (normalAx[q] !== normalAx[p] && normalAx[q] !== 2) braced = true; }
        const ab = (zlo[p] - hmin) * cellM;
        const dist = last == null ? 0 : Math.hypot(com[p][0] - com[last][0], com[p][1] - com[last][1], com[p][2] - com[last][2]) * cellM;
        if (dir < 0) { blocked++; info.push({ dir: -1, supported, braced, blocked: true }); }
        else {
          if (!supported) shoring++; if (!braced) bracing++; if (dir === 4) below4++; if (outOfPhase) viol++;
          let beforeFloor = false; for (const q of floorsUnder[p]) if (!placed[q]) { beforeFloor = true; break; }
          if (beforeFloor) flate++;
          if (isFloor[p] && dir === 4) fbelow++;
          cost += (supported ? 0 : 10000) + (braced ? 0 : 2000) + (tied ? 0 : 1000) + 200 * dirCost + 40 * Math.min(ab, 10) + 5 * dist;
          info.push({ dir, supported, braced, early: outOfPhase, glate: phase[p] < phMax, beforeFloor, floorBelow: isFloor[p] && dir === 4, lift });
        }
        placed[p] = 1; last = p; for (const qd of blocks[p]) cnt[qd]++;
        if (phase[p] > phMax) phMax = phase[p];
      }
      return { key: [blocked, fbelow, flate, gviol, viol, shoring, bracing, below4, cost], info };
    }
    // ---- the fixed site rule (default): tier by tier from the bottom
    //   1. floors of the tier;  2. walls of the tier, from the bottom up, corner panels first;  3. once every wall of the tier
    //   is in, the ceiling (which is also the floor of the next tier).  Within a group: a nearest-neighbour walk.
    const isCorner = parts.map((_, p) => {
      if (normalAx[p] === 2) return false;
      for (const q of touch[p]) if (normalAx[q] !== 2 && normalAx[q] !== normalAx[p] && zlo[q] <= zhi[p] && zhi[q] >= zlo[p]) return true;
      return false;
    });
    // interlocking faces between two panels = cell faces they share (finger against finger)
    const faces = parts.map(() => new Map()), facesTot = new Int32Array(n);
    cells.forEach((cs, p) => cs.forEach(c => {
      for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
        const d = c.slice(); d[ax] += sg; const q = owner.get(ck(d[0], d[1], d[2]));
        if (q !== undefined && q !== p) { faces[p].set(q, (faces[p].get(q) || 0) + 1); facesTot[p]++; }
      }
    }));
    const meshAt = [];
    const lexLess = (x, y) => { for (let t = 0; t < x.length; t++) if (x[t] !== y[t]) return x[t] < y[t]; return false; };                                   // faces locked with the panels already in place, per step
    function ruleOrder() {
      // group key: phase (level / walls of that level); in a level, ceilings of the tier below come before floors of the tier above
      const grp = p => [phase[p], normalAx[p] === 2 ? (role[p] === 0 ? 1 : 0) : 0, normalAx[p] === 2 ? 0 : zlo[p], isCorner[p] ? 0 : 1];
      const cmp = (a, b) => { const A = grp(a), B = grp(b); for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) return A[i] - B[i]; return 0; };
      const sorted = [...Array(n).keys()].sort((a, b) => cmp(a, b) || a - b);
      const out = [], placedR = new Uint8Array(n), mesh = new Int32Array(n); let last = null;
      for (let i = 0; i < sorted.length;) {
        let j = i; while (j < sorted.length && cmp(sorted[i], sorted[j]) === 0) j++;
        const g = sorted.slice(i, j);
        // within the group, every step: the panel locking the most faces with what is already built;
        // ties: the panel with the most faces overall, then the nearest to the previous panel
        while (g.length) {
          let bi = 0, bk = null;
          g.forEach((p, k) => {
            const d = last == null ? 0 : Math.hypot(com[p][0] - com[last][0], com[p][1] - com[last][1], com[p][2] - com[last][2]);
            const key = [-mesh[p], -facesTot[p], d, p];
            if (!bk || lexLess(key, bk)) { bk = key; bi = k; }
          });
          const p = g.splice(bi, 1)[0]; out.push(p); meshAt.push(mesh[p]); last = p; placedR[p] = 1;
          for (const [q, c] of faces[p]) mesh[q] += c;
        }
        i = j;
      }
      return out;
    }
    const order = ruleOrder(), ev = evaluate(order), info = ev.info;
    order.forEach((p, i) => { if (info[i]) { info[i].hang = !reach[p]; info[i].role = role[p]; info[i].corner = isCorner[p]; info[i].mesh = Math.round(meshAt[i] / (H * H)); info[i].storey = Math.max(1, Math.floor(phase[p] / 2) - (role[p] === 2 ? 1 : 0)); } });
    if (soft) {          // one raised wall means the whole ring of walls of that storey is raised with it
      const up = new Map();
      order.forEach((p, i) => { if (info[i].lift) { let z = zr[p][0]; for (const d of [0, 1, 2, 3]) for (const q of soft[d][p]) if (stands(p, q)) up.set(phase[p], Math.max(up.get(phase[p]) || 0, (zr[q][1] + 1 - z) / 2)); } });
      order.forEach((p, i) => { info[i].lift = normalAx[p] !== 2 && up.has(phase[p]) ? up.get(phase[p]) : 0; });     // in panel thicknesses
      up.forEach((v, ph) => { let last = -1; order.forEach((p, i) => { if (phase[p] === ph && normalAx[p] !== 2) last = i; }); if (last >= 0) info[last].lower = v; });
    }
    const blockedN = info.filter(x => x.blocked).length;
    return { order, info, rule: true, complete: blockedN === 0, removable: n - blockedN, core: 0, cost: ev.key[8], blockedN, hangN: reach.reduce((a, x) => a + (x ? 0 : 1), 0),
      shoring: ev.key[5], bracing: ev.key[6], fromBelow: ev.key[7], floorsFromBelow: ev.key[1] };
  }

  const API = { constructionOrder };
  root.FHO = API;
  if (typeof module === 'object' && module.exports) module.exports = API;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this);
