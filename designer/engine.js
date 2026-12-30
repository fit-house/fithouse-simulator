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
  // zs: look only at the cells of these layers (a Set of cell heights), for comparing layouts whose storeys do not overlap by themselves
  function overlapBlocks(parts, zs) {
    const own = new Map(), tags = new Map();
    parts.forEach((p, pi) => {
      if (zs) { let any = false; const a = p[8] + Math.min(0, 6 * p[2], 18 * p[5]), b = p[8] + Math.max(0, 6 * p[2], 18 * p[5]); for (const z of zs) if (z >= a && z <= b) any = true; if (!any) return; }
      const o = p.length >= 13 && (p[10] || p[11] || p[12]) ? p[10] + ',' + p[11] + ',' + p[12] : '', tag = (p[9] || 0) + '|' + o + '|';
      if (!tags.has(tag)) tags.set(tag, tags.size * 8589934592);
      const t = tags.get(tag);
      for (let q = 0; q < PART.length; q++) {
        const i = PART[q][0], j = PART[q][1], z = p[8] + i * p[2] + j * p[5]; if (zs && !zs.has(z)) continue;
        const x = p[6] + i * p[0] + j * p[3], y = p[7] + i * p[1] + j * p[4], k = t + ck(x, y, z), e = own.get(k);
        if (e === undefined) own.set(k, [pi, q]); else { e.push(pi, q); e.c = [x, y, z]; e.tag = tag; }
      }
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
  // ---- what a cut leaves behind: strength of every shape a finger of the panel can be left with.
  // 3D finite elements of the sandwich panel (12 mm OSB skins, 96 mm EPS core), 1463 shapes, verify/robust_cuts_2026-12-30:
  // the weaker of "pushed across the panel" and "pushed sideways", as a multiple of the panel's own narrowest finger (one
  // cell wide), in steps of 1/20 (base 36).  '-' nothing left, '!' a piece that hangs on nothing.
  // Index: per cell of the finger one of FM (all, none, half in u, half in v, half in w), first cell most significant.
  const FM = [255, 0, 85, 170, 51, 204, 15, 240], FM_UV = [255, 0, 51, 204, 85, 170, 15, 240], FING = {
    1: 'ZZVZZCZZNN!NCCDDZKHPXCWWZY!ZZCZZNT!OCCDDNCANNCLLZT9ZZCZFZT9ZZCFZZNKYTCTTN-!OCCDDK!!!A!55YO!ZSCNNCC!CCCCCTCASNCKKTD5NKCMFTD5NKCFMVKMRQCRR!!!!!!!!H!!!9!44!!!!!!!!AA!AAAAA!!!!!!!!9567757495677547ZYRZZCZZNO!OCCDDP!!!I!BBZZ!ZZCUUNS!OCCDDOCAONCLLZN7ZUCTFZN7ZUCFTCCCCCCCCCC!CCCCCC!!!A!55CC!CCCCCCC!CCCCCCCACCCCCCC5CCCCCCC5CCCCCZTQZZCZZCC!CCCCCXA9IQAJJZS!ZYCTTNN!NCCDDCCACCCCCZK7UTCSFZK7UTCFSZTRZZCZZDD!DCCDDW54BJ5BNZN!UTCWWLK!LCCDDDCADDCDDZM7TSCVFFF4FFCFFZTRZZCZZDD!DCCDDW54BJ5NBZN!UTCWWLK!LCCDDDCADDCDDFF4FFCFFZM7TSCFV',
    3: 'K-ACL!BB',
    4: 'ZZZCVZZZMMCC!MDDMTCC!ODDMCMCAMKKZJXCHPWWZZZC!ZZZZSZC9ZZEZSZC9ZEZZMTCKXSSM-CC!ODDCCCC!CCCTCMCARKKJ!A!!!55ZOTC!ZNNSDKC5MMFSDKC5MFMCCCCCCCCCCCC!CCCCCCC!CCCCCCCACCCC!A!!!55CCCC!CCCCCCC5CCCCCCC5CCCZTZCQZZZCCCC!CCCMMCC!NDDCCCCACCCWAQA9JJJZSYC!ZTTZKTC7TSEZKTC7TESUKPCMQRR!!!!!!!!AAAA!AAA!!!!!!!!G!9!!!44!!!!!!!!9575677495756747ZYZCRZZZMOCC!ODDMSCC!ODDOCNCAOKKO!I!!!BBZZZC!ZUUZMUC7ZUEZMUC7ZEUZSZCRZZZDDCC!DDDKKCC!KDDDCDCADDDW5J54BBNZMTC!TWWZMSC7TUEFFFC4FFFZSZCRZZZDDCC!DDDKKCC!KDDDCDCADDDW5J54BNBZMTC!TWWFFFC4FFFZMSC7TEU',
    5: 'OJPJOJOOJJK!KIGGPJP!PJOOI!!!I!77EEE!EEEEMEMBMEKKNDN3NDKFNDN3NDFKJHJIJ!HH!-!!!!!!EIH!I!99!!!!!!!!!E!!!!!!BCDBD!999B53C!8!9B53C!!8CCCCC!CC!C!!!!!!CCC!C!99!!!!!!!!!C!!!!!!BCCBC!999C53C!9!9C53C!!9LCMCLALLAAA!C988LCL!LAHHD!!!C!55AAA!C988GBIBH9FFGBH3J9F8GBH3J98FNINJM!MMGKI!H!99OJO!O!HHE!!!E!55EEE!E!99JDKBJ!HHLCK3L!FDLCK3L!DFJ!H!!!99!!!!!!!!B!B!!!77!!!!!!!!!!!!!!!!9!9!!!66A!6!!!7!A!6!!!!7NDNDN5LD9B6!A58!KCM!M5FBB!!!B!5!9B6!A59!HCJBI5F9EC93G5B!JBJ3J5CCNDNDN5DL9B6!A5!8KCM!M5BFB!!!B!!59B6!A5!9HCJBI59FJBJ3J5CCEC93G5!B',
    7: 'ZYZUZCZZNNN!CCDDZYZ!ZCZZZKPHXCWWNTO!CCDDNBN9MBKKZSZ9ZCZEZSZ9ZCEZYMXJSCRRN-O!CCDDYNZ!SCMMK!!!A!55BBB!BBBBTBS9MBKKSDM4KCMESDM4KCEMZXZQZCZZNOO!CCDDZZZ!ZCTTP!!!I!AANSO!CCDDOBO9MBKKZMZ7TCTEZMZ7TCETUJQLPCQQ!!!!!!!!!!!!!!!!H!!!9!44999!9999!!!!!!!!9476747494767447CCCCCCCCCCC!CCCCCCC!CCCCC!!!A!55BBB!BBBBCBC9CBCCCCC4CCCCCCC4CCCCZSZPYCYYCCC!CCCCZSZ!XCTTXAI9QAJJMMM!CCDDCBC9CBCCZKT7TCSEZKT7TCESZRZQYCYZDDD!CCDDZMT!TCVVW5A4J5ANKKK!CCDDDBD9DBDDZMT7SCUFEEE4ECEFZRZQYCZYDDD!CCDDZMT!TCVVW5A4J5NAKKK!CCDDDBD9DBDDEEE4ECFEZMT7SCFU',
  };
  // fingers = the cells that stand out of the straight core of the panel (1..5 x 1..17), each with its table
  const FINGERS = [[[0, 2], [0, 3], [0, 4], 1], [[0, 8], [0, 9], [0, 10], 1], [[0, 14], [0, 15], [0, 16], 1], [[1, 18], 3], [[2, 0], [3, 0], [4, 0], 4], [[5, 18], [6, 17], [6, 18], 5], [[6, 1], -3], [[6, 5], [6, 6], [6, 7], 7], [[6, 11], [6, 12], [6, 13], 7]]
    .map(f => ({ t: FING[Math.abs(f[f.length - 1])], m: f[f.length - 1] < 0 ? FM_UV : FM, q: f.slice(0, -1).map(([i, j]) => PIDX.get(i * 32 + j)) }));
  const LOOSE = 50000, THIN = 3000, WEAK = 1000, TYPE = 1000, memoLeft = new Map();
  // sig: "q:mask q:mask" of the trimmed cells (untouched cells are not listed) -> { thin, weak, loose, pen }
  //  thin: places narrower than one cell (128 mm) or not as thick as the panel; weak: how far the fingers fall short of the panel's own weakest finger
  function leftOver(sig) {
    let r = memoLeft.get(sig); if (r) return r;
    const K = new Uint8Array(PART.length).fill(255); if (sig) sig.split(' ').forEach(x => { const [q, m] = x.split(':'); K[q] = +m; });
    // half cells of the plan (14 x 38): 3 = full thickness, 1 / 2 = one half of it
    const G = new Uint8Array(16 * 40), at = (u, v) => (u + 1) * 40 + v + 1;
    let n = 0, first = -1;
    PART.forEach(([i, j], q) => { for (let o = 0; o < 4; o++) { const x = (K[q] >> o & 1) | (K[q] >> (o + 4) & 1) << 1; if (x) { const k = at(2 * i + (o & 1), 2 * j + (o >> 1)); G[k] = x; n += x === 3 ? 2 : 1; if (first < 0 && x === 3 && i > 1 && i < 5) first = k; } } });
    // everything must hang together across faces
    const seen = new Uint8Array(G.length), st = [[first, 3]]; let got = 0; if (first >= 0) { seen[first] = 3; got = 2; }
    while (first >= 0 && st.length) { const [k] = st.pop(); for (const d of [1, -1, 40, -40]) { const nk = k + d; let x = G[nk] & seen[k] & ~seen[nk]; if (!x) continue; if (G[nk] === 3) x = 3 & ~seen[nk]; seen[nk] |= x; got += x === 3 ? 2 : 1; st.push([nk, x]); } }
    const loose = got < n;
    // thin places: half cells that no square of one full cell at full thickness covers
    const ok = new Uint8Array(G.length), T = [];
    for (let k = 41; k < G.length - 41; k++) if (G[k] === 3 && G[k + 1] === 3 && G[k + 40] === 3 && G[k + 41] === 3) ok[k] = ok[k + 1] = ok[k + 40] = ok[k + 41] = 1;
    for (let k = 0; k < G.length; k++) if (G[k] && !ok[k]) T.push(k);
    let thin = 0; const S = new Set(T); while (S.size) { thin++; const q = [S.values().next().value]; S.delete(q[0]); while (q.length) { const k = q.pop(); for (const d of [1, -1, 40, -40]) if (S.has(k + d)) { S.delete(k + d); q.push(k + d); } } }
    let weak = 0; const fingers = [];
    for (const f of FINGERS) {
      if (f.q.every(q => K[q] === 255)) continue;
      let ix = 0; for (const q of f.q) { const m = f.m.indexOf(K[q]); ix = m < 0 || ix < 0 ? -1 : ix * 8 + m; }
      const c = ix < 0 ? '' : f.t[ix], v = c === '-' ? null : c === '!' ? 0 : c ? parseInt(c, 36) / 20 : 0.5;      // quarter pieces (three panels on one corner) are not in the table
      if (v !== null) { fingers.push(v); weak += Math.max(0, 0.8 - v) + 0.02 * Math.max(0, 1 - v); }      // from 0.8 up it counts as sound: the panel's own one-cell finger, near an end
    }
    r = { thin, weak, loose, fingers, pen: (loose ? LOOSE : 0) + thin * THIN + Math.round(weak * WEAK) };
    if (memoLeft.size > 60000) memoLeft.clear();
    memoLeft.set(sig, r); return r;
  }
  const toks = mk => mk.filter(([, m]) => m !== 255).map(([q, m]) => q + ':' + m);
  const canon = list => list.sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).join(' ');

  // ---- a joint = all the places where the same two panels overlap. The two share it, both of them always giving something:
  // a place can be halved by an upright plane or, when the joint has other places, go to one panel whole.
  function jointsOf(blocks) {
    const by = new Map(), out = [];
    for (const b of blocks) {
      if (b.ps.length > 2) { out.push({ ps: b.ps, blocks: [b] }); continue; }
      const k = Math.min(...b.ps) + '-' + Math.max(...b.ps); let j = by.get(k);
      if (!j) { by.set(k, j = { ps: b.ps.slice().sort((x, y) => x - y), blocks: [] }); out.push(j); }
      j.blocks.push(b);
    }
    return out;
  }
  // the same joint (same cells of both panels, same way up) has the same options wherever it occurs
  const memoJoint = new Map();
  function jointKey(parts, j) {
    const ax = j.ps.map(pi => partAxes(parts[pi]));
    return ax.map(a => a.map(v => v.join('')).join('')).join('/') + '|' + j.blocks.map(b => b.cells.map(c => j.ps.map(pi => c.qs[b.ps.indexOf(pi)]).join('.')).join(' ')).join(';');
  }
  function jointOptions(parts, j) {
    const key = jointKey(parts, j); let L = memoJoint.get(key);
    if (!L) {
      const claimed = new Map(j.ps.map(pi => [pi, new Set(j.blocks.flatMap(b => b.cells.map(c => c.qs[b.ps.indexOf(pi)])))]));
      L = jointOptionsOf(parts, j, claimed); L.forEach(o => { o.str = o.tok.map(t => canon(t.slice())); });
      if (memoJoint.size > 4000) memoJoint.clear();
      memoJoint.set(key, L);
    }
    return L;
  }
  function jointOptionsOf(parts, j, claimed) {
    const per = j.blocks.map(b => blockOptions(parts, b, claimed, j.blocks.length > 1).map(o => ({ masks: j.ps.map(pi => o.masks[b.ps.indexOf(pi)]), flat: o.flat, cut: o.d >= 0 ? 1 : 0 })));
    const size = l => l.reduce((n, o) => n * o.length, 1);
    if (size(per) > 300) per.forEach((o, i) => { const s = Math.min(...o.filter(x => x.cut).map(localPen)); per[i] = o.filter(x => !x.cut || localPen(x) === s).slice(0, 4); });
    if (size(per) > 300) per.forEach((o, i) => { const w = o.filter(x => !x.cut); if (w.length === 2) per[i] = w; });
    let acc = [{ masks: j.ps.map(() => []), flat: false, cut: 0 }];
    for (const o of per) { acc = acc.flatMap(a => o.map(x => ({ masks: a.masks.map((m, i) => m.concat(x.masks[i])), flat: a.flat || x.flat, cut: a.cut + x.cut }))); if (acc.length > 2048) acc.length = 2048; }
    // panels lying in one plane that overlap over a large area: also one straight line across all of it, each panel keeping its own side
    const cells = j.blocks.flatMap(b => b.cells.map(c => ({ c: c.c, q: j.ps.map(pi => c.qs[b.ps.indexOf(pi)]) })));
    if (j.ps.length === 2 && cells.length > 6) for (const d of [0, 1]) {
      const at = [...new Set(cells.map(x => x.c[d]))].sort((x, y) => x - y);
      for (const s of at.slice(1)) for (const w of [0, 1]) acc.push({ masks: [0, 1].map(i => cells.map(x => [x.q[i], (x.c[d] < s) === (i === w) ? 255 : 0])), flat: false, cut: 0 });
    }
    const gone = m => m.reduce((s, [, x]) => { let c = 8; for (let k = 0; k < 8; k++) c -= x >> k & 1; return s + c; }, 0);
    acc.forEach(o => { const g = o.masks.map(gone), t = g.reduce((a, b) => a + b, 0); o.gone = g; o.cost = (o.flat ? 10000 : 0) + Math.round(60 * (Math.max(...g) - Math.min(...g)) / t) + o.cut; o.tok = o.masks.map(toks); o.local = o.cost + localPen(o); });
    const both = acc.filter(o => o.gone.every(x => x > 0)), L = both.length ? both : acc;       // never one panel only
    return L.length > 64 ? L.sort((x, y) => x.local - y.local).slice(0, 64) : L;
  }
  const localPen = o => o.masks.reduce((s, mk) => s + leftOver(canon(toks(mk))).pen, 0);
  // the ways to share one block: halved along an axis d, the panel ps[lowBy] keeping the low half; whole: also all of it to one panel.
  function blockOptions(parts, b, claimed, whole) {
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
    let L = up.length ? up : ok.length ? ok : out;
    if (whole && b.ps.length === 2) {
      if (up.length) L = out.filter(o => !o.flat);        // a half may also hang on a neighbouring cell of the same joint: judged on the whole panel (leftOver)
      for (const w of [0, 1]) L = L.concat({ d: -1, lowBy: w, flat: false, masks: b.ps.map((pi, i) => b.cells.map(e => [e.qs[i], i === w ? 255 : 0])) });
    }
    return L;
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
  // null when no two panels overlap; else { keep: per panel null | Map(q -> mask), joints, types, typeOf, thin, weak, score }
  function cutPlan(parts) {
    if (!planMemo.has(parts)) planMemo.set(parts, planOf(parts));
    return planMemo.get(parts);
  }
  function planOf(parts, rounds) {      // rounds: a quick look (for comparing many layouts)
    const blocks = overlapBlocks(parts); if (!blocks.length) return null;
    const joints = jointsOf(blocks); joints.forEach(j => { j.opts = jointOptions(parts, j); });
    const pick = (API.choose || choose)(parts, joints, rounds), keep = parts.map(() => null);
    joints.forEach((j, ji) => { j.pick = j.opts[pick[ji]]; j.ps.forEach((pi, i) => j.pick.masks[i].forEach(([q, m]) => { if (m !== 255) (keep[pi] = keep[pi] || new Map()).set(q, m); })); });
    const sigs = keep.map(k => k ? canon([...k].map(([q, m]) => q + ':' + m)) : ''), types = [], idx = new Map();
    keep.forEach((k, pi) => { if (!k) return; const s = sigs[pi]; if (!idx.has(s)) { idx.set(s, types.length); types.push({ sig: s, keep: k, parts: [], left: leftOver(s) }); } types[idx.get(s)].parts.push(pi); });
    types.sort((x, y) => y.parts.length - x.parts.length || x.parts[0] - y.parts[0]);
    const typeOf = parts.map(() => -1); types.forEach((t, i) => t.parts.forEach(pi => { typeOf[pi] = i; }));
    const sum = f => types.reduce((s, t) => s + t.parts.length * f(t.left), 0), cost = joints.reduce((s, j) => s + j.pick.cost, 0);
    return { keep, blocks, joints, types, typeOf, thin: sum(l => l.thin), weak: sum(l => l.weak), cost, score: types.length * TYPE + sum(l => l.pen) + cost };
  }
  // Which option for which joint: no thin or weak remains first, then the fewest different trimmed panels, then an even share.
  // Search: repeated annealing with moves on one joint, on one kind of trim everywhere, and on one panel copying another; fixed seed.
  function choose(parts, joints, rounds) {
    const cost = joints.map(j => j.opts.map(o => o.cost)), local = joints.map(j => j.opts.map(o => o.local)), str = joints.map(j => j.opts.map(o => o.str));
    const at = new Map();                 // panel -> [[joint, side], ...]
    joints.forEach((j, ji) => j.ps.forEach((pi, i) => { if (!at.has(pi)) at.set(pi, []); at.get(pi).push([ji, i]); }));
    const pans = [...at.keys()], sig = (pi, pk) => { const L = at.get(pi); if (L.length === 1) return str[L[0][0]][pk[L[0][0]]][L[0][1]]; const t = []; for (const [ji, i] of L) for (const x of joints[ji].opts[pk[ji]].tok[i]) t.push(x); return canon(t); };
    // the same trim seen from a panel, wherever it occurs: "every panel trimmed like this" is changed in one move
    const strIx = new Map(); joints.forEach((j, ji) => j.opts.forEach((o, oi) => str[ji][oi].forEach((x, i) => { if (!strIx.has(x)) strIx.set(x, []); strIx.get(x).push([ji, i, oi]); })));
    let r = 12345; const rnd = n => { r = (r * 16807) % 2147483647; return r % n; };
    const nJ = joints.length, cheapest = local.map(c => c.indexOf(Math.min(...c)));
    const strictN = rounds ? 1 : 2, R = strictN + (rounds ? rounds - 1 : nJ > 60 ? 3 : 5);
    let best = null;
    for (let round = 0; round < R; round++) {
      // the first rounds look only among the soundest ways to share each joint, which the free search can miss
      const strict = round < strictN, okOpt = local.map((c, ji) => c.map((_, i) => i).filter(i => !strict || c[i] < c[cheapest[ji]] + 100));
      const pk = joints.map((_, ji) => round === 0 ? cheapest[ji] : okOpt[ji][rnd(okOpt[ji].length)]);
      const cnt = new Map(), S = new Map(); let c = 0;
      for (const pi of pans) { const s = sig(pi, pk); S.set(pi, s); cnt.set(s, (cnt.get(s) || 0) + 1); c += leftOver(s).pen; }
      const nT = () => cnt.size - (cnt.has('') ? 1 : 0);
      c += joints.reduce((t, _, ji) => t + cost[ji][pk[ji]], 0); let score = nT() * TYPE + c;
      const attempt = (ch, T) => {        // ch = [[joint, option], ...]
        if (strict && ch.some(([ji, o]) => local[ji][o] >= local[ji][cheapest[ji]] + 100)) return false;
        const old = ch.map(([ji]) => [ji, pk[ji]]), ps = new Set(); let dc = 0;
        for (const [ji, o] of ch) { dc += cost[ji][o] - cost[ji][pk[ji]]; pk[ji] = o; joints[ji].ps.forEach(p => ps.add(p)); }
        const back = []; for (const p of ps) { const s0 = S.get(p), s1 = sig(p, pk); if (s0 === s1) continue; back.push([p, s0]); dc += leftOver(s1).pen - leftOver(s0).pen; const k = cnt.get(s0) - 1; if (k) cnt.set(s0, k); else cnt.delete(s0); cnt.set(s1, (cnt.get(s1) || 0) + 1); S.set(p, s1); }
        const ns = nT() * TYPE + c + dc, d = ns - score;
        if (d < 0 || (d === 0 && rnd(4) === 0) || (T > 0 && rnd(1000000) / 1000000 < Math.exp(-d / T))) { score = ns; c += dc; return true; }
        for (const [p, s0] of back) { const s1 = S.get(p), k = cnt.get(s1) - 1; if (k) cnt.set(s1, k); else cnt.delete(s1); cnt.set(s0, (cnt.get(s0) || 0) + 1); S.set(p, s0); }
        for (const [ji, o] of old) pk[ji] = o; return false;
      };
      const N = 150 * nJ;
      for (let it = 0; it < N; it++) {
        const T = it < 0.8 * N ? 600 * Math.pow(0.01, it / (0.8 * N)) : 0;
        const mv = rnd(6);
        if (mv === 0) {                    // replace one trim by another on every panel that has it
          const ji = rnd(nJ), i = rnd(joints[ji].ps.length), x = str[ji][pk[ji]][i], y = str[ji][okOpt[ji][rnd(okOpt[ji].length)]][i]; if (x === y) continue;
          const ch = new Map();
          for (const [jj, ij, oj] of strIx.get(x)) if (pk[jj] === oj && !ch.has(jj)) { let b = -1; str[jj].forEach((z, o) => { if (z[ij] === y && (b < 0 || local[jj][o] < local[jj][b])) b = o; }); if (b >= 0) ch.set(jj, b); }
          if (ch.size) attempt([...ch], T);
        } else if (mv < 4) {               // make a panel equal to another one, where its joints allow it
          const p = pans[rnd(pans.length)], want = S.get(pans[rnd(pans.length)]); if (want === S.get(p)) continue;
          const W = new Set(want.split(' ')), ch = []; let n = 0, fail = false;
          for (const [ji, i] of at.get(p)) {
            let b = -1; joints[ji].opts.forEach((o, oi) => { if (o.tok[i].every(x => W.has(x)) && (b < 0 || o.tok[i].length > joints[ji].opts[b].tok[i].length || (o.tok[i].length === joints[ji].opts[b].tok[i].length && local[ji][oi] < local[ji][b]))) b = oi; });
            if (b < 0) { fail = true; break; } n += joints[ji].opts[b].tok[i].length; if (b !== pk[ji]) ch.push([ji, b]);
          }
          if (!fail && n === W.size && ch.length) attempt(ch, T);
        } else { const ji = rnd(nJ), o = okOpt[ji][rnd(okOpt[ji].length)]; if (o !== pk[ji]) attempt([[ji, o]], T); }
        if (T === 0 && (!best || score < best.score)) best = { score, pk: pk.slice() };
      }
      if (!best || score < best.score) best = { score, pk: pk.slice() };
    }
    return best.pk;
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
  // equally strong layouts of the same shell: re-solve with other tie-breaking weights, and turn and mirror every layout found
  // onto the shape itself (a mirrored panel is the same panel turned over)
  function layoutVariants(highs, cubes, first, relax, until, max) {
    const prob = tilingProblem(cubes), key = ps => ps.map(p => p.slice(0, 9).join()).sort().join(';'), out = [], seen = new Set();
    if (prob.error) return [first];
    const kc = new Map(prob.tiles.map(t => [tileToPart(t, 0).slice(0, 9).join(), KIND_COST[t.kind] || 0])), costOf = ps => ps.reduce((s, p) => s + (kc.get(p.slice(0, 9).join()) || 0), 0);
    const c0 = costOf(first), o0 = relax ? overlapBlocks(first).length : 0;
    const lo = [0, 1].map(k => Math.min(...cubes.map(c => c[k]))), hi = [0, 1].map(k => Math.max(...cubes.map(c => c[k])) + 1), S = new Set(cubes.map(k3)), syms = [];
    for (const sw of [0, 1]) for (const fx of [0, 1]) for (const fy of [0, 1]) {
      if (sw && hi[0] - lo[0] !== hi[1] - lo[1]) continue;
      const pt = (p, w) => { let x = p[0] - w * lo[0], y = p[1] - w * lo[1]; if (sw) [x, y] = [y, x]; if (fx) x = w * (hi[0] - lo[0]) - x; if (fy) y = w * (hi[1] - lo[1]) - y; return [x + w * lo[0], y + w * lo[1], p[2]]; };
      if (cubes.every(c => { const a = pt(c, 1), b = pt([c[0] + 1, c[1] + 1, c[2]], 1); return S.has(k3([Math.min(a[0], b[0]), Math.min(a[1], b[1]), c[2]])); })) syms.push(pt);
    }
    const add = ps => { let n = 0; for (const f of syms) {
      const q = ps.map(p => [...f(p.slice(0, 3), 0), ...f(p.slice(3, 6), 0), ...f(p.slice(6, 9), 6), ...p.slice(9)].map(x => x + 0)), k = key(q);
      if (!seen.has(k) && costOf(q) <= c0) { seen.add(k); out.push(q); n++; } }
      return n; };
    add(first); let dry = 0;
    for (let i = 1; i <= 60 && out.length < 4 * max && dry < 14 && Date.now() < until; i++) {
      const t0 = Date.now(); let sol;
      try { sol = highs.solve(tilingLP(prob, i * 7919, relax, true), { time_limit: 5, mip_rel_gap: 1e-4 }); } catch (e) { break; }
      if (sol.Status !== 'Optimal') break;
      const ps = prob.tiles.filter((t, k) => sol.Columns['t' + k] && sol.Columns['t' + k].Primal > 0.5).map(t => tileToPart(t, 0));
      if (costOf(ps) > c0 || (relax && overlapBlocks(ps).length > o0) || !add(ps)) dry++; else dry = 0;
      if (Date.now() - t0 > 2500) break;
    }
    if (out.length > max) { let r = 99; for (let i = out.length - 1; i > 1; i--) { r = (r * 16807) % 2147483647; const j = 1 + r % i; [out[i], out[j]] = [out[j], out[i]]; } out.length = max; }
    return out;
  }
  // partsPer[i] = a layout of split unit i -> the layouts, equally strong, that together need the fewest new panel types
  function fewestTypes(highs, cubes, floors, partsPer, relaxed, budget) {
    const split = storeySplit(cubes, floors), U = split.units, T0 = Date.now(), B = budget || 6000;
    const join = pp => split.levels.length ? joinStoreys(cubes, Object.assign({}, split, { units: U.slice(0, pp.length) }), pp) : pp[0];
    const base = cutPlan(join(partsPer));
    if (!base || (U.length === 1 && base.score < 1.1 * TYPE)) return { cands: [{ partsPer, n: base ? base.types.length : 0, thin: 0, score: base ? base.score : 0 }], before: base ? base.types.length : 0 };
    const shapeOf = u => { const lo = [0, 1, 2].map(k => Math.min(...u.cubes.map(c => c[k]))); return u.cubes.map(c => k3(c.map((x, k) => x - lo[k]))).sort().join(';'); }, shapes = U.map(shapeOf), nS = new Set(shapes).size;
    const cap = U.length > 2 ? 64 : 96, memo = new Map(), vars = U.map((u, i) => {
      // storeys of the same shape share their variants (moved to their place)
      const lo = [0, 1, 2].map(k => Math.min(...u.cubes.map(c => c[k]))), sh = shapes[i];
      const mv = (ps, s) => ps.map(p => [...p.slice(0, 6), p[6] + 6 * s * lo[0], p[7] + 6 * s * lo[1], p[8] + 6 * s * lo[2], ...p.slice(9)]);
      if (!memo.has(sh)) memo.set(sh, layoutVariants(highs, u.cubes, partsPer[i], relaxed && relaxed[i], T0 + B * 0.35 * (memo.size + 1) / nS, cap).map(ps => mv(ps, -1)));
      return memo.get(sh).map(ps => mv(ps, 1));
    });
    const jm = new Map(), zs = relaxed && relaxed.some(x => x) ? null : new Set(split.levels.map(L => 6 * L)), score = pp => jointScore(join(pp), jm, zs);
    // storey by storey: first how well each layout suits each layout of the units it stands on (pairs, a table), then the most
    // promising combinations as a whole, since panels between two joints count once for both
    let sd = 4711; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    let beam = vars[0].map((v, x) => [U.length === 1 ? score([v]) : 0, [v], [x]]);
    const tab = new Map(), under = U.map((u, i) => { const S = new Set(u.cubes.map(c => k3([c[0], c[1], c[2] - 1]))); return U.map((w, j) => j).filter(j => j < i && U[j].s === u.s - 1 && U[j].cubes.some(c => S.has(k3(c)))); });
    const pair = (j, i, x, y) => {
      const lo = [0, 1, 2].map(k => Math.min(...U[i].cubes.map(c => c[k])) - Math.min(...U[j].cubes.map(c => c[k]))), k = shapes[j] + '/' + shapes[i] + '/' + lo.join() + '/' + x + '/' + y;
      if (!tab.has(k)) tab.set(k, jointScore(joinStoreys(cubes, Object.assign({}, split, { units: [U[j], U[i]] }), [vars[j][x], vars[i][y]]), jm, zs));
      return tab.get(k);
    };
    for (let i = 1; i < U.length; i++) {
      const t0 = Date.now(), t1 = Math.max(t0 + 150, T0 + B * (0.35 + 0.45 * i / (U.length - 1))), last = i === U.length - 1, next = [], ys = vars[i].map((_, y) => [rnd(), y]).sort((a, b) => a[0] - b[0]).map(a => a[1]);
      let cand = [];
      search: for (const y of ys) for (const [s, pp, ix] of beam) { if ((cand.length & 63) === 63 && Date.now() > t0 + (t1 - t0) * 0.6) break search; cand.push([s + under[i].reduce((t, j) => t + pair(j, i, ix[j], y), 0) + rnd(), pp, ix, y]); }
      cand.sort((a, b) => a[0] - b[0]);
      for (const [, pp, ix, y] of cand) { if ((Date.now() > t1 && next.length >= 24) || next.length >= (last ? 2500 : 600)) break; const q = [...pp, vars[i][y]]; next.push([score(q) + rnd(), q, [...ix, y]]); }
      beam = next.sort((a, b) => a[0] - b[0]).slice(0, last ? 300 : 150);
    }
    // a quick plan of each, then the full plan of the most promising
    const quick = pp => { const pl = planOf(join(pp), 2); return pl ? pl.score : 0; };
    const top = []; for (const [, pp] of beam.sort((a, b) => a[0] - b[0])) { if (top.length > 7 && Date.now() - T0 > B * 0.9) break; top.push([quick(pp), pp]); }
    const looked = top.length; top.sort((a, b) => a[0] - b[0]);
    // cands[0] = the layout we started from; then the others, fewest thin places and types first. Among those the cuts come in a few
    // different kinds (told apart by their score), which sag differently: some of every kind, for the caller to compare
    const rate = pp => { const pl = cutPlan(join(pp)); return { partsPer: pp, n: pl ? pl.types.length : 0, thin: pl ? pl.thin : 0, loose: pl ? pl.types.filter(t => t.left && t.left.loose).length : 0, score: pl ? pl.score : 0 }; };
    const cls = c => c.thin * THIN + c.n * TYPE, c0 = rate(partsPer), kinds = new Map(); top.forEach(t => { const k = Math.round(t[0]); if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(t[1]); });
    const pickd = []; for (let d = 0; d < 6 && pickd.length < 12; d++) for (const L of [...kinds.values()].slice(0, 6)) if (L.length > d && pickd.length < 12) pickd.push(L[Math.floor(d * L.length / 6 + 1e-9) || Math.min(d, L.length - 1)]);
    const rest = pickd.map(rate).filter(c => c.score < c0.score - 0.5 || cls(c) <= cls(c0)).map((c, i) => [c, i]).sort((a, b) => cls(a[0]) - cls(b[0]) || a[1] - b[1]).map(a => a[0]).slice(0, 9);
    return { cands: [c0, ...rest], looked, before: c0.n, variants: vars.map(v => v.length), ms: Date.now() - T0 };
  }
  // quick estimate of cutPlan().score for comparing many layouts: each kind of joint is judged once (jm)
  function jointScore(parts, jm, zs) {
    const blocks = overlapBlocks(parts, zs), pat = new Map(), loops = new Set(); let s = 0;
    blocks.forEach(b => b.ps.forEach((pi, i) => { if (!pat.has(pi)) pat.set(pi, []); b.cells.forEach(c => pat.get(pi).push(c.qs[i])); }));
    pat.forEach((l, pi) => pat.set(pi, l.sort((x, y) => x - y).join()));
    for (const j of jointsOf(blocks)) {
      const O = jointOptions(parts, j); let v = jm.get(O);
      if (!v) { const m = Math.min(...O.map(o => o.local)); jm.set(O, v = { pen: m, twin: O.some(o => o.local < m + 100 && o.str[0] === o.str[1]) }); }
      s += v.pen; if (!v.twin && pat.get(j.ps[0]) === pat.get(j.ps[1])) loops.add(pat.get(j.ps[0]));       // the two sides cannot be one and the same type
    }
    return s + (new Set(pat.values()).size + loops.size) * TYPE;
  }

  const API = { overlapBlocks, cutPlan, partBoxes, partAxes, halfCells, halfX, trimRects, overlapPatterns, fewestTypes, jointScore, planOf, layoutVariants, leftOver, PROFILE, PART, partCells, Metric, partOff, realX, realOverlap, needsRefined, partsToBodies, resolveOffsets, tileGeom, assemblyOrder, contactModel, capacityLP, solveCapacity,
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
