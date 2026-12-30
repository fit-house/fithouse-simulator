(function () {
  'use strict';
  const D = window.FH_DATA, FH = window.FH;
  let LANG = 'ja';
  {   // ?lang= first, then the saved choice, then the browser language (each step on its own, so a blocked storage does not reset it)
    let q = null, saved = null;
    try { q = new URLSearchParams(location.search).get('lang'); } catch (e) { /* ignore */ }
    try { saved = localStorage.getItem('fithouse.lang'); } catch (e) { /* storage blocked */ }
    const nav = (navigator.language || 'ja').toLowerCase().startsWith('ja') ? 'ja' : 'en';
    LANG = q === 'en' || q === 'ja' ? q : saved === 'en' || saved === 'ja' ? saved : nav;
  }
  const T = (ja, en) => LANG === 'en' ? en : ja;
  const DESIGN = document.documentElement.classList.contains('design');   // design edition: forms, panel layout and assembly only (no earthquake simulation)
  if (DESIGN) { const bs = document.querySelector('.brand-sub'); if (bs) bs.remove(); ['.brand-mark', '.brand-sep'].forEach(q => { const e = document.querySelector(q); if (e) e.remove(); }); const bn = document.querySelector('.brand-name'); if (bn) bn.innerHTML = 'F.I.T <small>simulator</small>'; }
  const TOUCH = document.documentElement.classList.contains('touch');     // design edition on a touch screen
  D.dynPrecomputed = D.dynPrecomputed || ['760_120'];
  const $ = id => document.getElementById(id);
  window.FH_ANALYSIS = window.FH_ANALYSIS || {};

  // ------------------------------------------------------------------ DOM
  const canvas = $('viewport3d'), stageWrap = $('stageWrap');
  const modeGalleryBtn = $('modeGalleryBtn'), modeCreateBtn = $('modeCreateBtn');
  const galleryList = $('galleryList'), createPanelBody = $('createPanelBody');
  const leftPanelTitle = $('leftPanelTitle'), leftPanelBadge = $('leftPanelBadge');
  const stageFormName = $('stageFormName'), stageNameInput = $('stageNameInput'), stageFormDim = $('stageFormDim'), stageHint = $('stageHint'), stageActions = $('stageActions');
  const panelBtn = $('panelBtn'), panelBtnText = $('panelBtnText'), panelPop = $('panelPop'), panelLen = $('panelLen'), panelThk = $('panelThk');
  const panelShortVal = $('panelShortVal'), panelGridVal = $('panelGridVal'), panelPopBadge = $('panelPopBadge'), panelNote = $('panelNote');
  const fixToggleBtn = $('fixToggleBtn'), sectionToggleBtn = $('sectionToggleBtn'), weakToggleBtn = $('weakToggleBtn'), resetViewBtn = $('resetViewBtn');
  const buildOrderSlider = $('buildOrderSlider'), buildCountText = $('buildCountText'), playBuildBtn = $('playBuildBtn'), playIcon = $('playIcon');
  const verdictBadge = $('verdictBadge'), gaugeArc = $('gaugeArc'), gaugeDot = $('gaugeDot'), lambdaVal = $('lambdaVal'), verdictText = noteBox($('verdictText')), gaugeSub = $('gaugeSub');
  const partCountVal = $('partCountVal'), dimVal = $('dimVal'), modeVal = $('modeVal'), asmVal = $('asmVal'), massVal = $('massVal'), staticShindo = $('staticShindo');
  const dirSlider = $('dirSlider'), dirVal = $('dirVal');
  const recChips = $('recChips'), shindoChips = $('shindoChips'), shindoInfo = $('shindoInfo'), gradeTable = $('gradeTable'), hangVal = $('hangVal');
  const quakePlayer = $('quakePlayer'), qpPlay = $('qpPlay'), qpIcon = $('qpIcon'), qpSlider = $('qpSlider'), qpTime = $('qpTime'), qpChart = $('qpChart'), qpStatus = noteBox($('qpStatus'));
  const qSettle = $('qSettle'), panelVal = $('panelVal');
  const qJoint = $('qJoint'), qRes = $('qRes'), qSlide = $('qSlide'), qUplift = $('qUplift'), qPress = $('qPress');
  const frictionSlider = $('frictionSlider'), frictionVal = $('frictionVal'), shakeBtn = $('shakeBtn'), shakeBtnText = $('shakeBtnText');
  const tileBtn = $('tileBtn'), tileBtnText = $('tileBtnText'), createStatus = noteBox($('createStatus'));
  const groundSlider = $('groundSlider'), groundVal = $('groundVal'), groundGroup = $('groundGroup'), freeVal = $('freeVal'), fixedVal = $('fixedVal');
  const formNameInput = $('formNameInput'), saveFormBtn = $('saveFormBtn'), addBodyBtn = $('addBodyBtn');
  const importFormBtn = $('importFormBtn'), importFileInput = $('importFileInput');
  const clearVal = $('clearVal'), screwVal = $('screwVal');
  const staticBox = document.querySelector('.static-box');
  const formHelpBtn = $('formHelpBtn'), helpPop = $('helpPop'), helpBody = $('helpBody'), barDir = $('barDir');

  // ------------------------------------------------------------------ state
  const state = {
    mode: 'gallery', sel: null,
    direction: 0, friction: 0.40, fixed: false, ground: 0.4, clear: 0.5, screws: 0, rec: 'std', level: 3, barDir: 0, slabDir: 2, hand: false, mag: 1,
    levelOff: false, sectionCut: false, secAxis: 'x', secPos: 0.5, showWeak: !DESIGN, buildStep: 0, playingBuild: false,
    shaking: false, cutView: 'pink', cutType: -1, shakeTime: 0, collapsed: false, brush: '3', snap3: false,
    panel: { a: 760, t: 120 },
  };
  const MUS = D.mus, DIRS = D.dirs;
  let metric = FH.Metric(state.panel.a, state.panel.t);
  const panelKey = () => state.panel.a + '_' + state.panel.t;
  let current = null;   // {title, form, parts, order, complete, removable, dimsMM, nBodies, provider}

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // long notes: the first sentence stays visible as the heading, the rest opens with a “詳しく / Details” toggle
  function noteBox(el) {
    let text = el.textContent;                          // the placeholder in the page counts as the current text, so '' clears it
    if (!el.textContent.trim()) el.hidden = true;      // an empty note takes no space
    const render = () => {
      const t = text || '', ja = /[。]/.test(t);
      let i = ja ? t.indexOf('。') + 1 : (() => { const m = /[.!?](\s|$)/.exec(t.slice(20)); return m ? 20 + m.index + 1 : 0; })();
      const head = i > 0 ? t.slice(0, i).trim() : t, rest = i > 0 ? t.slice(i).trim() : '';
      el.hidden = !t;
      if (rest.length < 12 || t.length < 60) { el.textContent = t; return; }   // short notes stay whole
      const d = el.querySelector('details.note-more'), open = !!(d && d.open);
      el.innerHTML = `<span class="note-head">${esc(head)}</span><details class="note-more"${open ? ' open' : ''}><summary>${esc(T('詳しく', 'Details'))}</summary><div>${esc(rest)}</div></details>`;
    };
    return {
      get textContent() { return text; },
      set textContent(v) { v = v == null ? '' : String(v); if (v === text) return; text = v; render(); },
      get el() { return el; },
    };
  }
  const fmtM = mm => (mm / 1000).toFixed(1);
  const fmtD = x => String(Math.round(x * 10) / 10);
  function b64ToInt8(s) { const bin = atob(s); const a = new Int8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = (bin.charCodeAt(i) << 24) >> 24; return a; }
  function interpDir(table, deg) {
    const d = ((deg % 360) + 360) % 360, i0 = Math.floor(d / 45) * 45, i1 = (i0 + 45) % 360, t = (d - i0) / 45;
    const a = table[i0], b = table[i1];
    if (a == null || b == null || isNaN(a) || isNaN(b)) return null;
    return a * (1 - t) + b * t;
  }
  const nearestDir = deg => (Math.round((((deg % 360) + 360) % 360) / 45) * 45) % 360;
  function normMech(rows) {            // rows: [vx,vy,vz,wx,wy,wz] (m, rad) -> max part motion = 1
    if (!rows) return null;
    let mx = 0; rows.forEach(r => { mx = Math.max(mx, Math.hypot(r[0], r[1], r[2]) + Math.hypot(r[3], r[4], r[5])); });
    return mx ? rows.map(r => r.map(x => x / mx)) : rows;
  }

  // ------------------------------------------------------------------ analysis providers
  const loadedAnalysis = {};
  function loadAnalysis(key) {
    if (!D.precomputed.includes(key)) return Promise.resolve(null);
    if (window.FH_ANALYSIS[key]) return Promise.resolve(window.FH_ANALYSIS[key]);
    if (!loadedAnalysis[key]) loadedAnalysis[key] = new Promise(res => {
      const s = document.createElement('script'); s.src = 'analysis_' + key + '.js';
      s.onload = () => res(window.FH_ANALYSIS[key] || null); s.onerror = () => res(null);
      document.head.appendChild(s);
    });
    return loadedAnalysis[key];
  }
  // ground condition keys: 'free' (= ground friction 0.6), 'g0.4', 'g0.8', 'fixed' (no sliding on the ground)
  const gkFor = (fixed, g) => fixed ? 'fixed' : Math.abs(g - 0.6) < 1e-6 ? 'free' : 'g' + g.toFixed(1);
  const gVal = gk => gk === 'fixed' ? 3.0 : gk === 'free' ? 0.6 : parseFloat(gk.slice(1));
  const curGK = () => gkFor(state.fixed, state.ground);
  function tableLambda(T, mu, gk, deg) {
    const G = T[gk]; if (!G) return undefined;
    let i = 0; while (i < MUS.length - 2 && mu > MUS[i + 1]) i++;
    const t = Math.max(0, Math.min(1, (mu - MUS[i]) / (MUS[i + 1] - MUS[i])));
    const a = interpDir(G[MUS[i]].lam, deg), b = interpDir(G[MUS[i + 1]].lam, deg);
    return a == null || b == null ? null : a * (1 - t) + b * t;
  }
  function tableMech(T, mu, gk, deg) {
    const G = T[gk]; if (!G) return undefined;
    const nd = nearestDir(deg), byDist = MUS.slice().sort((a, b) => Math.abs(a - mu) - Math.abs(b - mu));
    const mi = byDist.find(m => G[m] && G[m].mech && G[m].mech[nd]);      // saved analyses may keep the mechanism for one friction only
    const s = mi != null ? G[mi].mech[nd] : null;
    if (!s) return null;
    const q = b64ToInt8(s), out = [];
    for (let i = 0; i < q.length / 6; i++) out.push([0, 1, 2, 3, 4, 5].map(k => q[6 * i + k] / 127));
    return normMech(out);
  }
  // precomputed table where available, otherwise computed in the browser
  // T: a table, or a function returning the table analysed on this computer (null until “Analyse” has run)
  function makeProvider(live, T) {
    const tb = () => (typeof T === 'function' ? T() : T) || null;
    return {
      lambda(mu, gk, deg) { const t = tb(), v = t ? tableLambda(t, mu, gk, deg) : undefined; return v === undefined ? null : v; },
      mech(mu, gk, deg) { const t = tb(), v = t ? tableMech(t, mu, gk, deg) : undefined; return v === undefined ? null : v; },
      ensure() {}, busy: () => false, progress: gk => (tb() && tb()[gk]) ? 8 : 0,
    };
  }
  const pendingProvider = { lambda: () => null, mech: () => null, ensure() {}, busy: () => true, progress: () => 0 };

  // workers: one for tiling, one for analysis (analysis jobs are cancelled by terminating the worker)
  function makeWorkerPool() {
    let w = null, seq = 0; const pending = new Map();
    const get = () => {
      if (!w) {
        w = new Worker('engine.js');
        w.onmessage = ev => {
          const m = ev.data, p = pending.get(m.id); if (!p) return;
          if (m.type === 'progress') { p.onProgress && p.onProgress(m); return; }
          pending.delete(m.id);
          if (m.type === 'error') p.reject(new Error(m.error)); else p.resolve(m.result);
        };
        w.onerror = e => { for (const p of pending.values()) p.reject(new Error(e.message || 'worker error')); pending.clear(); w = null; };
      }
      return w;
    };
    return {
      call(msg, onProgress) {
        return new Promise((resolve, reject) => {
          const id = ++seq; pending.set(id, { resolve, reject, onProgress });
          try { get().postMessage(Object.assign({ id }, msg)); } catch (e) { pending.delete(id); reject(e); }
        });
      },
      cancel() { if (w) { w.terminate(); w = null; } for (const p of pending.values()) p.reject(new Error('cancelled')); pending.clear(); },
    };
  }
  const tilePool = makeWorkerPool(), anaPool = makeWorkerPool();

  const liveCache = new Map();   // sig -> {muFixedKey -> {dir: {lam, mech}}}
  let liveJob = null;            // {sig, key}
  let engineErr = null;
  function liveProvider(sig, parts) {
    const slot = () => { if (!liveCache.has(sig)) liveCache.set(sig, {}); return liveCache.get(sig); };
    const key = (mu, gk) => mu.toFixed(2) + '|' + gk + '|' + panelKey();
    const failed = new Set();
    const P = {
      lambda(mu, gk, deg) {
        const c = slot()[key(mu, gk)]; if (!c) return null;
        const t = {}; DIRS.forEach(d => { if (c[d]) t[d] = c[d].lam; });
        const v = interpDir(t, deg); if (v != null) return v;
        const nd = nearestDir(deg); return c[nd] ? c[nd].lam : null;
      },
      mech(mu, gk, deg) { const c = slot()[key(mu, gk)]; const r = c && c[nearestDir(deg)]; return r ? normMech(r.mech) : null; },
      busy: () => !!(liveJob && liveJob.sig === sig),
      progress: gk => { const c = slot()[key(state.friction, gk)]; return c ? Object.keys(c).length : 0; },
      ensure(gks) {
        // first unfinished condition in priority order (current ground, then fixed)
        let gk = null, c = null, k = null, missing = [];
        for (const g of gks) {
          k = key(state.friction, g); c = slot()[k] || (slot()[k] = {});
          if (failed.has(k)) continue;
          missing = DIRS.filter(d => !c[d]); if (missing.length) { gk = g; break; }
        }
        if (!gk) return;
        if (liveJob && liveJob.sig === sig && liveJob.key === k) return;
        if (liveJob) anaPool.cancel();
        const nd = nearestDir(state.direction);
        missing.sort((x, y) => (Math.min(Math.abs(x - nd), 360 - Math.abs(x - nd))) - (Math.min(Math.abs(y - nd), 360 - Math.abs(y - nd))));
        liveJob = { sig, key: k }; engineErr = null;
        const cc = c, kk = k;
        anaPool.call({ type: 'analyze', parts, mu: state.friction, muGround: gVal(gk), dirs: missing, panel: [state.panel.a, state.panel.t] },
          m => { cc[m.dir] = m.res; updateUI(); })
          .then(res => { Object.assign(cc, res); })
          .catch(err => { if (err.message !== 'cancelled') { failed.add(kk); engineErr = engineError(err); } })
          .finally(() => { if (liveJob && liveJob.sig === sig && liveJob.key === kk) liveJob = null; updateUI(); });
      },
    };
    return P;
  }
  function engineError(err) {
    const m = String(err && err.message || err);
    if (/wasm|WebAssembly|importScripts|Worker|NetworkError|Failed to fetch|Content Security/i.test(m))
      return T('この表示環境では計算エンジン（WebAssembly）を読み込めませんでした。フォルダ版（起動.command）で開くと計算できます。', 'The calculation engine (WebAssembly) could not be loaded in this viewer. Open the folder version (起動.command) to run calculations.');
    return m;
  }
  // '#m2': panels that overlap are both trimmed, shared out so that no thin place is left (FH.cutPlan); results saved for older cuts (one-sided, or halves) no longer match
  const partsSig = parts => { let h = 0; const s = JSON.stringify(parts); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return parts.length + ':' + h + (FH.cutPlan(parts) ? '#m2' : ''); };

  // ------------------------------------------------------------------ three.js scene
  let scene, camera, renderer, assemblyGroup, gridHelper, raycaster, planeGround, dirLight;
  let orbit = { theta: 0.72, phi: 1.05, radius: 5.8, targetY: 1.0 }, orbitHome = Object.assign({}, orbit), radiusRange = [2.6, 10.5];
  const clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
  const WOOD = new THREE.Color(0xd8b98f), WEAK = new THREE.Color(0xeb4721), EDGE = new THREE.Color(0x5a4430), EDGE_W = new THREE.Color(0x99240b);
  const BODY_TONES = [1.0, 0.9, 0.96, 0.86];
  // number of storeys of a layout (storey s of a body is lifted by s thicknesses; only layouts with shared panels have them)
  function storeysOf(parts) {
    if (!parts || !parts.some(p => p[13] === 1)) return 1;
    const lv = new Map();     // body -> heights of its shared panels
    parts.forEach(p => { if (p[13] !== 1) return; const b = p[9] || 0; if (!lv.has(b)) lv.set(b, new Set()); lv.get(b).add(p[8] - (p[12] || 0)); });
    return 1 + Math.max(...[...lv.values()].map(v => v.size));
  }

  const partShape = new THREE.Shape(FH.PROFILE.map(([x, y]) => new THREE.Vector2(x, y)));
  const extr = new THREE.ExtrudeGeometry(partShape, { depth: 100, bevelEnabled: false });
  const PART_POS = (extr.index ? extr.toNonIndexed() : extr).getAttribute('position').array;
  const PART_EDGE = new THREE.EdgesGeometry(extr, 20).getAttribute('position').array;
  // canonical vertex -> integer cell boundary (U,V,W multiples of 100 mm)
  const PART_IDX = Int16Array.from(PART_POS, x => Math.round(x / 100) * 2);      // in half cells
  const EDGE_IDX = Int16Array.from(PART_EDGE, x => Math.round(x / 100) * 2);
  // surface of a trimmed panel (what FH.cutPlan leaves of it): triangles and feature edges, in half cells
  const trimGeoCache = new Map();
  function trimGeo(type) {
    if (trimGeoCache.has(type.sig)) return trimGeoCache.get(type.sig);
    const S = new Set(), id = (i, j, k) => (i + 2) * 4096 + (j + 2) * 8 + k + 2;
    FH.PART.forEach(([i, j], q) => { const m = type.keep.has(q) ? type.keep.get(q) : 255; for (let b = 0; b < 8; b++) if (m >> b & 1) S.add(id(2 * i + (b & 1), 2 * j + (b >> 1 & 1), b >> 2 & 1)); });
    const N = [14, 38, 2], pos = [], edge = [], seenE = new Set();
    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3, c = (a + 2) % 3;                       // (b, c) is right-handed seen from +a
      for (let pl = 0; pl <= N[a]; pl++) for (const sg of [1, -1]) {
        const at = (x, y, z) => { const r = [0, 0, 0]; r[a] = x; r[b] = y; r[c] = z; return S.has(id(r[0], r[1], r[2])); };
        const F = new Set(); for (let y = 0; y < N[b]; y++) for (let z = 0; z < N[c]; z++) if (sg > 0 ? at(pl - 1, y, z) && !at(pl, y, z) : at(pl, y, z) && !at(pl - 1, y, z)) F.add(y * 64 + z);
        if (!F.size) continue;
        // directed outline, solid on the left; at a point where two corners touch, turn left so that the pieces stay apart
        const seg = new Map(), add = (p, q) => { const k = p[0] * 64 + p[1]; if (!seg.has(k)) seg.set(k, []); seg.get(k).push(q); };
        for (const k of F) { const y = k >> 6, z = k & 63; if (!F.has(k - 1) || z === 0) add([y, z], [y + 1, z]); if (!F.has(k + 64)) add([y + 1, z], [y + 1, z + 1]); if (!F.has(k + 1) || z === 63) add([y + 1, z + 1], [y, z + 1]); if (!F.has(k - 64)) add([y, z + 1], [y, z]); }
        const loops = [];
        for (const [k0, L0] of seg) while (L0.length) {
          let p = [k0 >> 6, k0 & 63], q = L0.pop(); const loop = [p], start = k0;
          for (;;) {
            loop.push(q); const k = q[0] * 64 + q[1]; if (k === start) break;
            const L = seg.get(k), d = [q[0] - p[0], q[1] - p[1]]; let bi = 0;
            if (L.length > 1) bi = L.findIndex(r => d[0] * (r[1] - q[1]) - d[1] * (r[0] - q[0]) > 0); if (bi < 0) bi = 0;
            p = q; q = L.splice(bi, 1)[0];
          }
          loop.pop();
          const n = loop.length; loops.push(loop.filter((q1, i) => { const p1 = loop[(i + n - 1) % n], r1 = loop[(i + 1) % n]; return (q1[0] - p1[0]) * (r1[1] - q1[1]) !== (q1[1] - p1[1]) * (r1[0] - q1[0]); }));
        }
        const area = L => L.reduce((s, p, i) => { const q = L[(i + 1) % L.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
        const inside = (p, L) => { let r = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) if ((L[i][1] > p[1]) !== (L[j][1] > p[1]) && p[0] < (L[j][0] - L[i][0]) * (p[1] - L[i][1]) / (L[j][1] - L[i][1]) + L[i][0]) r = !r; return r; };
        const outer = loops.filter(L => area(L) > 0).map(L => ({ L, holes: [] }));
        loops.filter(L => area(L) < 0).forEach(H => { const P = [H[0][0] + 0.01, H[0][1] + 0.01], o = outer.find(o => inside(P, o.L)) || outer[0]; if (o) o.holes.push(H); });
        const put = (arr, q) => { const r = [0, 0, 0]; r[a] = pl; r[b] = q[0]; r[c] = q[1]; arr.push(r[0], r[1], r[2]); };
        for (const { L, holes } of outer) {
          const V2 = X => X.map(q => new THREE.Vector2(q[0], q[1])), all = L.concat(...holes);
          for (const t of THREE.ShapeUtils.triangulateShape(V2(L), holes.map(V2))) (sg > 0 ? t : [t[0], t[2], t[1]]).forEach(i => put(pos, all[i]));
        }
        for (const L of loops) L.forEach((q, i) => { const r = L[(i + 1) % L.length], e = []; put(e, q); put(e, r); const k = [e.slice(0, 3).join(), e.slice(3).join()].sort().join('|'); if (!seenE.has(k)) { seenE.add(k); edge.push(...e); } });
      }
    }
    const g = { pos: Int16Array.from(pos), edge: Int16Array.from(edge) }; trimGeoCache.set(type.sig, g); return g;
  }

  function cellsExtent(parts) {
    const loMM = [1e12, 1e12, 1e12], hiMM = [-1e12, -1e12, -1e12];
    for (const p of parts) {
      const o = FH.partOff(p);
      for (const c of FH.partCells(p)) for (let k = 0; k < 3; k++) {
        const a = FH.realX(metric, c[k], o[k]), b = FH.realX(metric, c[k] + 1, o[k]);
        if (a < loMM[k]) loMM[k] = a; if (b > hiMM[k]) hiMM[k] = b;
      }
    }
    return { loMM, hiMM, size: [0, 1, 2].map(k => hiMM[k] - loMM[k]) };
  }
  // display map: mm (z-up) -> metres (y-up), centred on `off` (mm)
  const makeMap = off => (x, y, z) => [(x - off[0]) / 1000, (z - off[2]) / 1000, -(y - off[1]) / 1000];

  function buildAssemblyMeshes(parts, order, map) {
    const N = order.length, plan = FH.cutPlan(parts), geoOf = pi => plan && plan.typeOf[pi] >= 0 ? trimGeo(plan.types[plan.typeOf[pi]]) : { pos: PART_IDX, edge: EDGE_IDX };
    // every panel takes the same number of vertices; shorter ones are filled up with a repeated point
    const NV = Math.max(PART_IDX.length, ...(plan ? plan.types.map(t => trimGeo(t).pos.length) : [])) / 3, NE = Math.max(EDGE_IDX.length, ...(plan ? plan.types.map(t => trimGeo(t).edge.length) : [])) / 3;
    const pos = new Float32Array(N * NV * 3), col = new Float32Array(N * NV * 3);
    const epos = new Float32Array(N * NE * 3), ecol = new Float32Array(N * NE * 3);
    order.forEach((pi, n) => {
      const p = parts[pi], u = p.slice(0, 3), v = p.slice(3, 6), w = FH.cross(u, v), off = FH.partOff(p);
      const X0 = h => FH.halfX(metric, h, off[0]), X1 = h => FH.halfX(metric, h, off[1]), X2 = h => FH.halfX(metric, h, off[2]);
      const o = [0, 1, 2].map(k => 2 * (p[6 + k] + (u[k] < 0 ? 1 : 0) + (v[k] < 0 ? 1 : 0) + (w[k] < 0 ? 1 : 0)));
      const put = (src, dst, cnt, base) => {
        for (let k = 0; k < cnt; k++) {
          const j = 3 * k < src.length ? 3 * k : 0, U = src[j], V = src[j + 1], W = src[j + 2];
          const q = map(X0(o[0] + U * u[0] + V * v[0] + W * w[0]), X1(o[1] + U * u[1] + V * v[1] + W * w[1]), X2(o[2] + U * u[2] + V * v[2] + W * w[2]));
          dst.set(q, 3 * (base + k));
        }
      };
      const G = geoOf(pi); put(G.pos, pos, NV, n * NV); put(G.edge, epos, NE, n * NE);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(epos, 3)); eg.setAttribute('color', new THREE.BufferAttribute(ecol, 3));
    // section attributes: local thickness normal, mid-plane origin, and tone index (updated per frame during shaking)
    const cutNormal = new Float32Array(N * NV * 3), cutOrigin = new Float32Array(N * NV * 3), cTone = new Float32Array(N * NV);
    const restCutN = new Float32Array(N * 3), restCutO = new Float32Array(N * 3);
    order.forEach((pi, n) => {
      const p = parts[pi], w = FH.cross(p.slice(0, 3), p.slice(3, 6)), wk = w[0] ? 0 : w[1] ? 1 : 2, off = FH.partOff(p), cw = p[6 + wk];
      const mid = (FH.realX(metric, cw, off[wk]) + FH.realX(metric, cw + 1, off[wk])) / 2, q = [0, 0, 0]; q[wk] = mid;
      const dq = map(q[0], q[1], q[2]), dAx = wk === 0 ? 0 : wk === 2 ? 1 : 2;
      const nx = dAx === 0 ? 1 : 0, ny = dAx === 1 ? 1 : 0, nz = dAx === 2 ? 1 : 0;
      restCutN.set([nx, ny, nz], 3 * n); restCutO.set(dq, 3 * n);
      for (let k = 0; k < NV; k++) {
        const o3 = 3 * (n * NV + k);
        cutNormal[o3] = nx; cutNormal[o3 + 1] = ny; cutNormal[o3 + 2] = nz;
        cutOrigin[o3] = dq[0]; cutOrigin[o3 + 1] = dq[1]; cutOrigin[o3 + 2] = dq[2];
      }
      cTone.fill(pi, n * NV, (n + 1) * NV);
    });
    g.setAttribute('cutNormal', new THREE.BufferAttribute(cutNormal, 3)); g.setAttribute('cutOrigin', new THREE.BufferAttribute(cutOrigin, 3)); g.setAttribute('cutTone', new THREE.BufferAttribute(cTone, 1));
    return { NV, NE, g, eg, basePos: pos.slice(), baseEPos: epos.slice(), baseCutNormal: cutNormal.slice(), baseCutOrigin: cutOrigin.slice(), restCutN, restCutO };
  }

  let A = null, blockGroup = null, ghostMesh = null, stepArrow = null;

  // Section fill. The inside (back) faces of a cut panel are seen exactly where the cut plane passes through the
  // panel, so they are coloured by the point where the view ray meets the plane: OSB skins as brown bands, the EPS
  // core light with hatching whose direction alternates from panel to panel, overlapping corner cubes in magenta.
  const SEC = { plane: new THREE.Vector4(-1, 0, 0, 0), group: new THREE.Vector3(), t: 0.12, tO: 0.012,
    ovLo: Array.from({ length: 16 }, () => new THREE.Vector3()), ovHi: Array.from({ length: 16 }, () => new THREE.Vector3()), ovN: 0 };
  function makeSectionMaterial() {
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, clippingPlanes: [] });
    m.onBeforeCompile = sh => {
      sh.uniforms.uPlane = { get value() { return SEC.plane.set(clipPlane.normal.x, clipPlane.normal.y, clipPlane.normal.z, clipPlane.constant); } }; sh.uniforms.uGroup = { get value() { return assemblyGroup.position; } }; sh.uniforms.uCam = { get value() { return camera.position; } };   // three does not upload cameraPosition for basic materials
      sh.uniforms.uT = { get value() { return SEC.t; } }; sh.uniforms.uTo = { get value() { return SEC.tO; } };
      sh.uniforms.uOvLo = { value: SEC.ovLo }; sh.uniforms.uOvHi = { value: SEC.ovHi }; sh.uniforms.uOvN = { get value() { return (Q.t && Q.t.length) || state.cutView === 'cut' ? 0 : SEC.ovN; } };
      sh.vertexShader = 'attribute vec3 cutNormal; attribute vec3 cutOrigin; attribute float cutTone;\nvarying vec3 vCutN; varying vec3 vCutO; varying float vTone; varying vec3 vWorldP;\n' +
        sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vCutN = cutNormal; vCutO = cutOrigin; vTone = cutTone; vWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'uniform vec4 uPlane; uniform vec3 uGroup; uniform vec3 uCam; uniform float uT; uniform float uTo; uniform vec3 uOvLo[16]; uniform vec3 uOvHi[16]; uniform int uOvN;\nvarying vec3 vCutN; varying vec3 vCutO; varying float vTone; varying vec3 vWorldP;\n' +
        sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
  vec3 dir = normalize(vWorldP - uCam);
  float den = dot(uPlane.xyz, dir);
  vec3 P = vWorldP;
  if (abs(den) > 1e-5) P = uCam + dir * (-(dot(uPlane.xyz, uCam) + uPlane.w) / den);
  vec3 L = P - uGroup;
  float d = abs(dot(L - vCutO, normalize(vCutN))), half_ = 0.5 * uT;
  vec2 fc = gl_FragCoord.xy;
  float par = mod(vTone, 2.0);
  float hatch = step(0.82, fract(((par < 0.5) ? (fc.x + fc.y) : (fc.x - fc.y)) / 9.0));
  vec3 col;
  if (d > half_ - uTo) col = vec3(0.79, 0.56, 0.31) * (0.94 + 0.06 * fract(vTone * 0.37));      // OSB skin
  else col = mix(vec3(0.975, 0.965, 0.94), vec3(0.80, 0.77, 0.71), hatch);                        // EPS core
  if (half_ - d < 0.0035) col = vec3(0.36, 0.27, 0.18);                                           // outline of the panel faces
  for (int i = 0; i < 16; i++) {
    if (i >= uOvN) break;
    if (all(greaterThanEqual(L, uOvLo[i])) && all(lessThanEqual(L, uOvHi[i]))) {
      col = vec3(1.0, 0.31, 0.85);
    }
  }
  vec4 diffuseColor = vec4(col, opacity);`);
    };
    return m;
  }
  const GROUND = { a: '#dcebdc', b: '#c9dfca', line: '#6f8f74', x: '#eb4721', y: '#2f8f4e' };
  function initThree() {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.localClippingEnabled = true;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
    scene.add(new THREE.HemisphereLight(0xfff9f2, 0xe4ddd6, 0.90));
    dirLight = new THREE.DirectionalLight(0xfff5e8, 0.85);
    dirLight.position.set(5, 9, 6); dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048; dirLight.shadow.mapSize.height = 2048; dirLight.shadow.bias = -0.001;
    scene.add(dirLight); scene.add(dirLight.target);
    const fillLight = new THREE.DirectionalLight(0xe8e4f5, 0.35); fillLight.position.set(-5, 4, -4); scene.add(fillLight);
    const underLight = new THREE.DirectionalLight(0xf5efe6, 0.35); underLight.position.set(1, -8, 2); scene.add(underLight);
    planeGround = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.14 }));
    planeGround.rotation.x = -Math.PI / 2; planeGround.receiveShadow = true; scene.add(planeGround);
    assemblyGroup = new THREE.Group(); scene.add(assemblyGroup);
    if (DESIGN) initGround();
    raycaster = new THREE.Raycaster();
    resizeViewport(); animate();
  }
  // Design edition: a coloured ground whose cells are the cells of the blocks. Fields of 3×3 cells (one module) alternate in tone,
  // the X axis is red and the Y axis green as in CAD software. Seen from below only the lines are drawn, so the form stays visible.
  let ground = null;
  function initGround() {
    const c = h => new THREE.Color(h), mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, extensions: { derivatives: true },
      uniforms: { uO: { value: new THREE.Vector2() }, uC: { value: new THREE.Vector2() }, uA: { value: 0.76 }, uR: { value: 20 }, uPx: { value: 1 },
        cA: { value: c(GROUND.a) }, cB: { value: c(GROUND.b) }, cL: { value: c(GROUND.line) }, cX: { value: c(GROUND.x) }, cY: { value: c(GROUND.y) } },
      vertexShader: 'varying vec2 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `
  varying vec2 vW; uniform vec2 uO, uC; uniform float uA, uR, uPx; uniform vec3 cA, cB, cL, cX, cY;
  float ln(float d, float f, float w) { return 1.0 - smoothstep(w * 0.5 - 0.5, w * 0.5 + 0.5, d / f); }
  float near(float v) { return abs(fract(v - 0.5) - 0.5); }
  void main() {
    vec2 g = vec2(vW.x - uO.x, uO.y - vW.y) / uA, f = max(fwidth(g), vec2(1e-5));      // in cells, from the origin
    float dense = max(f.x, f.y);
    vec2 h = g / 3.0, fh = f / 3.0;
    vec2 q = fract(h * 0.5); vec2 t = vec2(q.x < 0.5 ? min(q.x, 0.5 - q.x) : -min(q.x - 0.5, 1.0 - q.x), q.y < 0.5 ? min(q.y, 0.5 - q.y) : -min(q.y - 0.5, 1.0 - q.y)) * 2.0;
    vec2 k = clamp(t / fh, -1.0, 1.0);                                                 // softened edge between the fields
    float chk = 0.5 + 0.5 * k.x * k.y * (1.0 - smoothstep(0.25, 0.8, max(fh.x, fh.y)));
    vec3 col = mix(cA, cB, chk);
    float thin = max(ln(near(g.x), f.x, uPx), ln(near(g.y), f.y, uPx)) * (1.0 - smoothstep(0.08, 0.35, dense));
    float bold = max(ln(near(h.x), fh.x, 1.8 * uPx), ln(near(h.y), fh.y, 1.8 * uPx)) * (1.0 - smoothstep(0.08, 0.45, max(fh.x, fh.y)));
    float line = max(thin * 0.38, bold * 0.62);
    float ax = ln(abs(g.y), f.y, 2.4 * uPx), ay = ln(abs(g.x), f.x, 2.4 * uPx);
    float fade = 1.0 - smoothstep(0.25, 1.0, length(vW - uC) / uR);
    float a = gl_FrontFacing ? 1.0 : max(line * 0.7, max(ax, ay));
    col = mix(col, cL, line); col = mix(col, cY, ay); col = mix(col, cX, ax);
    gl_FragColor = vec4(col, a * fade);
  }` });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat); mesh.rotation.x = -Math.PI / 2; mesh.position.y = -0.003; mesh.renderOrder = -3; scene.add(mesh);
    planeGround.renderOrder = -2; planeGround.material.opacity = 0.2; planeGround.material.depthWrite = false;
    const letter = (ch, color) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
      x.fillStyle = color; x.beginPath(); x.arc(64, 64, 60, 0, Math.PI * 2); x.fill(); x.fillStyle = '#ffffff'; x.font = '700 76px Arimo, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, 64, 69);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, sizeAttenuation: false })); sp.renderOrder = -1; scene.add(sp); return sp;
    };
    ground = { mat, x: letter('X', GROUND.x), y: letter('Y', GROUND.y) };
  }
  // origin = the corner of cell 0,0 while building, the corner of the form in the gallery; the letters stand clear of the form
  function placeGround() {
    if (!ground) return;
    const a = state.panel.a / 1000, t = state.panel.t / 1000, u = ground.mat.uniforms; let ox, oz, ex = 0, ey = 0;
    if (state.mode === 'create') {
      const b = custom.bodies[custom.active] || custom.bodies[0], o = b ? b.off : [0, 0, 0]; ox = groupShift[0] + o[0] * t; oz = groupShift[1] - o[1] * t;
      for (const q of custom.bodies) for (const s of q.cubes) { const i = s.indexOf(','), j = s.indexOf(',', i + 1); ex = Math.max(ex, +s.slice(0, i) + 1); ey = Math.max(ey, +s.slice(i + 1, j) + 1); }
      ex = Math.max(ex, 3); ey = Math.max(ey, 3);
    } else { const d = (current && current.dimsMM) || [0, 0, 0]; ox = -d[0] / 2000; oz = d[1] / 2000; ex = d[0] / 1000 / a; ey = d[1] / 1000 / a; }
    u.uO.value.set(ox, oz); u.uA.value = a;
    const far = v => (Math.ceil(v / 3 - 0.2) * 3 + 1.5) * a;
    ground.x.position.set(ox + far(ex), 0.02, oz); ground.y.position.set(ox, 0.02, oz - far(ey));
  }
  function tickGround() {       // fades out around the point one looks at; the letters keep their size on screen
    const u = ground.mat.uniforms, k = 26 / Math.max(300, canvas.clientHeight) * 2 * Math.tan(camera.fov * Math.PI / 360);
    u.uC.value.set(orbit.tx || 0, orbit.tz || 0); u.uR.value = Math.max(9, orbit.radius * 2.4); u.uPx.value = renderer.getPixelRatio();
    ground.x.scale.set(k, k, 1); ground.y.scale.set(k, k, 1);
  }
  function setGrid(extentM) {
    if (ground) { placeGround(); return; }
    if (gridHelper) {
      scene.remove(gridHelper);
      if (gridHelper.geometry) gridHelper.geometry.dispose();
      const mats = Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material];
      mats.forEach(m => m && m.dispose());
    }
    const step = state.panel.a / 1000, n = Math.max(10, Math.ceil(extentM / step) + 6);
    gridHelper = new THREE.GridHelper(n * step, n, 0xbab4c4, 0xd8d3e0); gridHelper.position.y = 0.002; scene.add(gridHelper);
  }
  let fitK = 1;      // design edition: how much further back the camera stands because the view is narrow
  const fitFor = asp => DESIGN ? Math.max(1, 1.15 / Math.max(0.3, asp)) : 1;
  function frame(dimsM) {
    const L = Math.max(dimsM[0], dimsM[1], dimsM[2], 1.9); fitK = fitFor(camera.aspect);
    orbit = { theta: 0.72, phi: 1.05, radius: (L * 2.7 + 2) * fitK, targetY: Math.max(0.9, dimsM[1] * 0.4) };
    orbitHome = Object.assign({}, orbit); radiusRange = [L * 0.6, (L * 6 + 8) * Math.max(1, fitK)];
    const s = L * 0.9 + 1;
    Object.assign(dirLight.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 0.5, far: L * 6 + 20 });
    dirLight.position.set(L * 0.9 + 3, L * 1.6 + 5, L * 1.1 + 3); dirLight.shadow.camera.updateProjectionMatrix();
    setGrid(L * 1.4);
  }
  function clearAssembly() {
    SEC.ovN = 0; const sb = document.getElementById('buildStepInfo'); if (sb) sb.hidden = true;
    if (stepArrow) stepArrow.visible = false;
    if (A) {
      for (const G of [A.ovl, A.shared]) if (G) {
        const geos = new Set(), mats = new Set();
        G.traverse(o => { if (o.geometry) geos.add(o.geometry); if (o.material) mats.add(o.material); });
        geos.forEach(g => g.dispose()); mats.forEach(m => m.dispose());
        assemblyGroup.remove(G);
      }
      assemblyGroup.remove(A.mesh); assemblyGroup.remove(A.cut); assemblyGroup.remove(A.edges);
      A.mesh.material.dispose(); A.edges.material.dispose(); A.cut.material.dispose();
      A.g.dispose(); A.eg.dispose(); A = null;
    }
  }

  const orderCache = new Map();
  // assembly sequence: the fixed site rule (order.js), the same for every form
  function constructionOrderCached(parts) {
    const k = partsSig(parts) + '|' + panelKey();
    if (!orderCache.has(k)) {
      let r;
      try { r = window.FHO ? FHO.constructionOrder(parts, metric) : null; } catch (e) { r = null; }
      if (!r) { const o = FH.assemblyOrder(parts); r = { order: o.order, info: o.order.map(() => null), complete: o.complete, removable: o.removable, core: 0 }; }
      orderCache.set(k, r);
    }
    return orderCache.get(k);
  }
  // one assembly step k (1..n): what the panel is, how it goes in, and what it needs while building
  function stepDesc(k) {
    if (!A || !A.orderInfo) return null;
    const inf = A.orderInfo[k - 1]; if (!inf) return null;
    let how, role = null, type = -1;
    if (inf.core) how = T('互いにかみ合う部分：1枚ずつまっすぐには入らないため、まとめて同時に組む（壁を少し浮かせて床を差し込むなど）', 'Interlocked group: these panels cannot go in one at a time by straight moves, so they are put together at the same time (e.g. holding the walls slightly raised while the floor slides in)');
    else if (inf.blocked) how = T('まっすぐには差し込めない：隣のパネルを少し浮かせる・ずらすなどの工夫が必要', 'Cannot go in by one straight move: lift or shift a neighbouring panel slightly to fit it');
    else how = inf.dir === 5 ? T('上から下ろす', 'Lower from above') : inf.dir === 4 ? T('下から押し上げる', 'Push up from below') : T('横から差し込む', 'Slide in sideways');
    const liftMM = x => fmtD(x * metric.t);
    if (inf.lift && !inf.core && !inf.blocked) how = T(`${liftMM(inf.lift)}mm浮かせて（台に載せて）`, `Held ${liftMM(inf.lift)} mm up on blocks: `) + how;
    if (inf.lower) how += T(`。これでこの階の壁がそろうので、台を抜いて全体を${liftMM(inf.lower)}mm下ろし、下の階にはめる`, `. The walls of this storey are now complete: take out the blocks and lower them together by ${liftMM(inf.lower)} mm into the storey below`);
    if (inf.role != null && !inf.core) {
      const st = inf.storey || 1;
      role = inf.role === 0 ? T(`${st}層目の床`, `tier ${st} floor`) : inf.role === 1 ? (inf.corner ? T(`${st}層目の壁（角）`, `tier ${st} corner wall`) : T(`${st}層目の壁`, `tier ${st} wall`))
        : inf.role === 2 ? T(`${st}層目の天井`, `tier ${st} ceiling`) : T(`${st}層目の床（${st - 1}層目の天井）`, `tier ${st} floor (ceiling of tier ${st - 1})`);
    }
    { const plan = curPlan(), t = plan ? plan.typeOf[A.order[k - 1]] : -1; if (t >= 0) { type = t; if (role) role += T(`・型${typeName(t)}`, `, type ${typeName(t)}`); } }
    const mesh = inf.role != null && !inf.core && inf.mesh != null && k > 1 ? T(`噛み合う面 ${inf.mesh}`, `${inf.mesh} faces interlocked`) : '';
    const warn = [];
    if (inf.floorBelow) warn.push(T('床を先に置く原則の例外：ほぞのかみ合いのため、壁を入れたあとに下から押し上げる', 'exception to floor-first: the joints only let this floor go in after its walls, pushed up from below'));
    if (!inf.core && !inf.supported) warn.push(inf.hang ? T('仮の支えが必要（完成後も下から支えがないため、木栓などで固定）', 'needs shoring – and pinning (e.g. dowels), as nothing supports it from below even when finished') : T('仮の支えが必要（下のパネルが入るまで）', 'needs temporary shoring until the panel below is in'));
    if (!inf.core && !inf.braced) warn.push(T('倒れ止めの控えが必要', 'needs temporary bracing'));
    return { inf, role, how, mesh, warn, type };
  }
  function stepInfoText() {
    if (!A || !A.orderInfo || !current || !current.parts) return null;
    const n = current.parts.length, k = state.buildStep;
    if (k <= 0 || k >= n) return null;
    const d = stepDesc(k); if (!d) return null;
    return { main: `${k}/${n} · ` + (d.role ? d.role + ' · ' : '') + d.how + (d.mesh ? ' · ' + d.mesh : ''), warn: d.warn.join(' · ') };
  }
  function showParts(parts, opts) {
    clearAssembly();
    const ext = cellsExtent(parts);
    const off = opts.keepOrigin ? [0, 0, 0] : [(ext.loMM[0] + ext.hiMM[0]) / 2, (ext.loMM[1] + ext.hiMM[1]) / 2, ext.loMM[2]];
    const map = makeMap(off);
    const asm = constructionOrderCached(parts);
    const built = buildAssemblyMeshes(parts, asm.order, map);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.02, side: THREE.FrontSide, clippingPlanes: [], clipShadows: true });
    const emat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, clippingPlanes: [] });   // panel joints drawn clearly
    const cutMat = makeSectionMaterial();   // seen only where the cut opens a panel
    SEC.t = metric.t / 1000; SEC.tO = (window.FHD && FHD.MAT ? FHD.MAT.tO : 0.012);
    const mesh = new THREE.Mesh(built.g, mat); mesh.castShadow = true; mesh.receiveShadow = true;
    const edges = new THREE.LineSegments(built.eg, emat);
    const cut = new THREE.Mesh(built.g, cutMat); cut.visible = false;
    assemblyGroup.add(mesh); assemblyGroup.add(cut); assemblyGroup.add(edges);
    const comsD = asm.order.map(pi => {
      const cs = FH.partCells(parts[pi]), off = FH.partOff(parts[pi]); const s = [0, 0, 0];
      cs.forEach(c => { for (let k = 0; k < 3; k++) s[k] += (FH.realX(metric, c[k], off[k]) + FH.realX(metric, c[k] + 1, off[k])) / 2; });
      return map(s[0] / cs.length, s[1] / cs.length, s[2] / cs.length);
    });
    A = Object.assign(built, { mesh, edges, cut, extMM: ext, map, order: asm.order, orderInfo: asm.info, parts, comsD, bodies: parts.map(p => p[9] || 0) });
    // cells claimed by two panels of the same shell (layouts that cannot close exactly): glowing boxes on top
    const own = new Map(), ovl = [];
    parts.forEach((p, pi) => { const b = p[9] || 0; for (const c of FH.partCells(p)) { const k = b + '|' + c.join(','); const q = own.get(k); if (q === undefined) own.set(k, pi); else if (q !== pi && q !== -1) { ovl.push({ c, off: FH.partOff(p) }); own.set(k, -1); } } });
    A.overlapCells = ovl;
    SEC.ovN = Math.min(16, ovl.length);
    ovl.slice(0, 16).forEach(({ c, off }, i) => {
      const lo = [0, 1, 2].map(k => FH.realX(metric, c[k], off[k])), hi = [0, 1, 2].map(k => FH.realX(metric, c[k] + 1, off[k]));
      const a = map(lo[0], lo[1], lo[2]), b = map(hi[0], hi[1], hi[2]);
      SEC.ovLo[i].set(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])); SEC.ovHi[i].set(Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2]));
    });
    if (ovl.length) {
      const grp = new THREE.Group(), pad = 2;   // a hair larger than the cell so it shows over the panel faces
      const fill = new THREE.MeshBasicMaterial({ color: 0xff4fd8, transparent: true, opacity: 0.9, clippingPlanes: [] });
      const line = new THREE.LineBasicMaterial({ color: 0xff2bc4, clippingPlanes: [] });
      // seen through the panels in front of it: a faint pink ghost with its outline (no section needed to find it)
      const ghost = new THREE.MeshBasicMaterial({ color: 0xff4fd8, transparent: true, opacity: 0.28, depthTest: false, depthWrite: false, clippingPlanes: [] });
      const ghostLine = new THREE.LineBasicMaterial({ color: 0xff2bc4, transparent: true, opacity: 0.85, depthTest: false, clippingPlanes: [] });
      for (const { c, off } of ovl) {
        const lo = [0, 1, 2].map(k => FH.realX(metric, c[k], off[k]) - pad), hi = [0, 1, 2].map(k => FH.realX(metric, c[k] + 1, off[k]) + pad);
        const ctr = map((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), box = new THREE.BoxGeometry((hi[0] - lo[0]) / 1000, (hi[2] - lo[2]) / 1000, (hi[1] - lo[1]) / 1000);
        const m = new THREE.Mesh(box, fill); m.position.set(...ctr); grp.add(m);
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(box), line); e.position.set(...ctr); grp.add(e);
        const gm = new THREE.Mesh(box, ghost); gm.position.set(...ctr); gm.renderOrder = 20; grp.add(gm);
        const ge = new THREE.LineSegments(new THREE.EdgesGeometry(box), ghostLine); ge.position.set(...ctr); ge.renderOrder = 21; grp.add(ge);
      }
      assemblyGroup.add(grp); A.ovl = grp; A.ovlFill = fill;
    }
    Object.assign(current, { parts, order: asm.order, complete: asm.complete, removable: asm.removable, core: asm.core, asm, dimsMM: ext.size, nBodies: new Set(parts.map(p => p[9] || 0)).size });
    if (!opts.keepCamera) frame([ext.size[0] / 1000, ext.size[2] / 1000, ext.size[1] / 1000]);
    state.buildStep = parts.length;
  }

  function weakSet() {
    const mech = currentMech(); if (!mech || !state.showWeak) return null;
    const cl = classify(mech, currentLambda()); if (!cl || cl.global) return null;
    const mag = mech.map(r => Math.hypot(r[0], r[1], r[2]) + Math.hypot(r[3], r[4], r[5]));
    const mx = Math.max(...mag, 1e-9); return mag.map(x => x / mx);
  }
  const DIR_VEC = [[1, 0, 0], [-1, 0, 0], [0, 0, -1], [0, 0, 1], [0, 1, 0], [0, -1, 0]];
  function updateStepArrow() {
    if (!A || !A.orderInfo || !(state.buildStep > 0 && state.buildStep < A.order.length) || (Q.t && Q.t.length)) {
      if (stepArrow) stepArrow.visible = false;
      return;
    }
    const n = state.buildStep - 1, inf = A.orderInfo[n];
    if (!inf || inf.dir < 0 || !DIR_VEC[inf.dir]) { if (stepArrow) stepArrow.visible = false; return; }
    if (!stepArrow) {
      stepArrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 0.6, 0x2563eb, 0.16, 0.11);
      stepArrow.renderOrder = 25;
      assemblyGroup.add(stepArrow);
    }
    const dv = DIR_VEC[inf.dir], c = A.comsD[n], len = Math.max(0.45, state.panel.a / 1000 * 0.85), offset = 0.12;
    const dir = new THREE.Vector3(dv[0], dv[1], dv[2]).normalize();
    stepArrow.position.set(c[0] - dir.x * (len + offset), c[1] - dir.y * (len + offset), c[2] - dir.z * (len + offset));
    stepArrow.setDirection(dir);
    stepArrow.setLength(len, Math.min(0.18, len * 0.35), 0.10);
    stepArrow.visible = true;
  }
  // ------------------------------------------------------------------ new panel types (panels trimmed where they overlap)
  const TYPE_COL = [0x4f9d97, 0x8f7cc3, 0x9aa83f, 0xc77f5a, 0x5b8db8, 0xb0678f, 0x7d8a96, 0xb89a3c].map(h => new THREE.Color(h));
  const typeName = i => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + i % 26);
  const typeHex = i => '#' + TYPE_COL[i % TYPE_COL.length].getHexString();
  const WHITE = new THREE.Color(0xffffff);
  const curPlan = () => A && A.parts ? FH.cutPlan(A.parts) : null;
  const typeBadge = i => `<span class="ct-badge" style="background:${typeHex(i)}">${typeName(i)}</span>`;
  // plan of a panel seen on its face, long side across; what is cut off is pink (hatched: only half of the thickness)
  function typeSVG(type, i, big) {
    const M = metric, X = h => FH.halfX(M, h, 0), [sw, sl] = M.panel, m = big ? 60 : 24, f = v => +v.toFixed(1), id = 'ch' + i + (big ? 'b' : 's');
    const out = FH.PROFILE.map(([x, y]) => `${f(X(y / 50))},${f(X(x / 50))}`).join(' ');
    const R = FH.trimRects(type.keep), k = big ? 1 : 1.6;
    let s = `<svg class="ct-svg" viewBox="${-m} ${-m} ${f(sl + 2 * m)} ${f(sw + 2 * m)}" role="img" aria-label="${esc(T(`型${typeName(i)}の図：ピンクが削る所`, `Type ${typeName(i)}: pink is cut off`))}"><defs><pattern id="${id}" width="44" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="44" height="44" fill="#ff4fd8" fill-opacity=".18"/><rect width="16" height="44" fill="#ff4fd8"/></pattern></defs>`;
    s += `<polygon points="${out}" fill="#f1dfc6" stroke="#171717" stroke-width="${8 * k}" stroke-linejoin="round"/>`;
    R.forEach((r, n) => {
      const x = X(r.v0), y = X(r.u0), w = X(r.v1) - x, h = X(r.u1) - y;
      s += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${r.w === 2 ? '#ff4fd8' : `url(#${id})`}" stroke="#d6339f" stroke-width="${8 * k}"/>`;
      if (big) { const cx = Math.max(50, Math.min(sl - 50, x < sl / 2 ? x + w + 58 : x - 58)), cy = y + h / 2; s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="42" fill="#fff" stroke="#171717" stroke-width="6"/><text x="${f(cx)}" y="${f(cy + 19)}" text-anchor="middle" font-size="54" font-weight="700" font-family="Arimo, sans-serif" fill="#171717">${n + 1}</text>`; }
    });
    return s + '</svg>';
  }
  const typeRole = (type, parts) => {
    const c = [0, 0]; type.parts.forEach(pi => { const p = parts[pi]; c[p[2] || p[5] ? 0 : 1]++; });
    return [c[0] ? T(`壁 ${c[0]}枚`, `${c[0]} wall`) : '', c[1] ? T(`床・天井 ${c[1]}枚`, `${c[1]} floor/ceiling`) : ''].filter(Boolean).join(T('・', ', '));
  };
  const cutBox = document.createElement('div'); cutBox.className = 'cut-box'; cutBox.hidden = true;
  if (DESIGN) document.querySelector('.stage-left').appendChild(cutBox); else $('anaBox').parentNode.insertBefore(cutBox, $('anaBox'));
  let cutSig = null;
  function setCutView(v, type) { state.cutView = v; state.cutType = type == null ? -1 : type; renderCuts(); paint(); }
  function renderCuts() {
    const plan = curPlan(); cutBox.hidden = !plan; if (!plan) { cutSig = null; closeCutDlg(); return; }
    if (state.cutType >= plan.types.length) state.cutType = -1;
    const sig = partsSig(A.parts) + '|' + panelKey() + '|' + LANG + '|' + state.cutView + '|' + state.cutType;
    if (sig === cutSig) return; cutSig = sig;
    const n = A.parts.length, nt = plan.types.reduce((s, t) => s + t.parts.length, 0);
    if (DESIGN) {
      const only = state.cutView === 'cut' && state.cutType >= 0 ? typeBadge(state.cutType) : '';
      cutBox.innerHTML = `<button class="tool-pill ct-open">${T('新しいパネル', 'New panels')} <b>${T(`${plan.types.length}種類・${nt}枚`, `${plan.types.length} type${plan.types.length > 1 ? 's' : ''}, ${nt}`)}</b>${only}</button>`
        + `<div class="seg-tray ct-seg" role="group"><button class="seg-btn${state.cutView === 'pink' ? ' active' : ''}" data-cv="pink" aria-pressed="${state.cutView === 'pink'}">${T('重なる所', 'Overlaps')}</button><button class="seg-btn${state.cutView === 'cut' ? ' active' : ''}" data-cv="cut" aria-pressed="${state.cutView === 'cut'}">${T('削った形', 'Trimmed')}</button></div>`;
      cutBox.querySelectorAll('[data-cv]').forEach(b => b.addEventListener('click', () => setCutView(b.dataset.cv)));
      cutBox.querySelector('.ct-open').addEventListener('click', openCutDlg);
      if (!cutDlg.hidden) fillCutDlg();
      if (DOCK.matches) requestAnimationFrame(keepInView);       // the bar takes room over the form
      return;
    }
    cutBox.innerHTML = `<div class="ct-head"><span class="field-label">${T('新しく必要なパネル', 'New panels needed')}</span><b>${T(`${plan.types.length}種類・${nt}枚`, `${plan.types.length} type${plan.types.length > 1 ? 's' : ''}, ${nt} panels`)}</b></div>`
      + `<p class="ct-lead">${T(`重なる所は、垂直の面で切り分け、重なる2枚を両方とも削って組みます。細い所や薄い所が残らないように、削る場所を2枚に振り分けています。残りの${n - nt}枚は標準のパネルのままです。`, `Where two panels overlap, the overlap is divided by upright planes and both are trimmed, shared out so that no thin or narrow piece is left. The other ${n - nt} panels stay standard.`)}</p>`
      + `<div class="seg-tray ct-seg" role="group"><button class="seg-btn${state.cutView === 'pink' ? ' active' : ''}" data-cv="pink" aria-pressed="${state.cutView === 'pink'}">${T('重なる所', 'Overlaps')}</button><button class="seg-btn${state.cutView === 'cut' ? ' active' : ''}" data-cv="cut" aria-pressed="${state.cutView === 'cut'}">${T('削った形', 'Trimmed')}</button></div>`
      + plan.types.map((t, i) => { const R = FH.trimRects(t.keep);
        return `<button class="ct-card${state.cutView === 'cut' && state.cutType === i ? ' active' : ''}" data-ct="${i}" aria-pressed="${state.cutView === 'cut' && state.cutType === i}" title="${esc(T('押すと、この型のパネルだけを3Dで色付けします', 'Press to colour only the panels of this type in 3D'))}"><span class="ct-row">${typeBadge(i)}<b>${T(`型${typeName(i)}`, `Type ${typeName(i)}`)}</b><span class="ct-sub">${esc(typeRole(t, A.parts))}</span><span class="ct-n">${T(`${R.length}か所`, `${R.length} cut${R.length > 1 ? 's' : ''}`)}</span></span>${typeSVG(t, i, false)}</button>`; }).join('')
      + `<button class="ghost-btn ct-open">${T('図面と寸法を見る', 'Drawings and dimensions')}</button>`;
    cutBox.querySelectorAll('[data-cv]').forEach(b => b.addEventListener('click', () => setCutView(b.dataset.cv)));
    cutBox.querySelectorAll('[data-ct]').forEach(b => b.addEventListener('click', () => { const i = +b.dataset.ct, on = state.cutView === 'cut' && state.cutType === i; setCutView('cut', on ? -1 : i); }));
    cutBox.querySelector('.ct-open').addEventListener('click', openCutDlg);
    if (!cutDlg.hidden) fillCutDlg();
  }
  // drawings with the size and place of every cut
  const cutDlg = document.createElement('div'); cutDlg.className = 'cut-dlg'; cutDlg.hidden = true; cutDlg.setAttribute('role', 'dialog'); cutDlg.setAttribute('aria-modal', 'true'); document.body.appendChild(cutDlg);
  let cutDlgFrom = null;
  function fillCutDlg() {
    const plan = curPlan(); if (!plan) return;
    const X = h => Math.round(FH.halfX(metric, h, 0) * 10) / 10, [sw, sl, st] = metric.panel, half = plan.types.some(t => FH.trimRects(t.keep).some(r => r.w !== 2));
    // strength of the weakest finger a type is left with, against the narrowest finger of a standard panel (FM table in engine.js)
    const strong = t => { const s = t.left && t.left.fingers.length ? Math.min(...t.left.fingers) : 0; return s ? `<p class="cd-str">${s >= 1 ? T('削ったあとに残る突起の強さ（計算値）：標準のいちばん細い突起と同じか、それ以上', 'Strength of the fingers left after the cuts (calculated): as strong as the narrowest standard finger, or stronger') : T(`削ったあとに残る突起の強さ（計算値）：いちばん弱い所で、標準のいちばん細い突起の約${Math.round(s * 100)}%`, `Strength of the fingers left after the cuts (calculated): the weakest has about ${Math.round(s * 100)}% of the narrowest standard finger`)}</p>` : ''; };
    cutDlg.setAttribute('aria-label', T('新しく必要なパネルの図面', 'Drawings of the new panels'));
    cutDlg.innerHTML = `<div class="cd-card"><button class="help-close" aria-label="${T('閉じる', 'Close')}">×</button><h3>${T('新しく必要なパネルの図面', 'Drawings of the new panels')}</h3>`
      + `<p>${T(`標準のパネル（${fmtD(sw)}×${fmtD(sl)}×${fmtD(st)}mm）から、ピンクの所を削り落とします。${half ? `斜線の所は、厚さの半分（${fmtD(st / 2)}mm）だけを削ります。` : ''}位置は、図の左上の角から測った長さです（mm）。`, `Cut the pink areas off a standard panel (${fmtD(sw)}×${fmtD(sl)}×${fmtD(st)} mm). ${half ? `Hatched areas are cut to half the thickness only (${fmtD(st / 2)} mm). ` : ''}Positions are measured from the top left corner of the drawing (mm).`)}</p>`
      + plan.types.map((t, i) => `<section class="cd-type"><h4>${typeBadge(i)}${T(`型${typeName(i)}`, `Type ${typeName(i)}`)}<span>${esc(typeRole(t, A.parts))}</span>${DESIGN ? `<button class="tool-pill cd-show" data-show="${i}">${T('3Dで見る', 'Show in 3D')}</button>` : ''}</h4><div class="cd-draw">${typeSVG(t, i, true)}</div><div class="cd-tab"><table><tr><th>${T('番号', 'No.')}</th><th>${T('横の位置', 'Across')}</th><th>${T('縦の位置', 'Down')}</th><th>${T('削る大きさ（横×縦）', 'Size (across × down)')}</th><th>${T('深さ', 'Depth')}</th></tr>`
        + FH.trimRects(t.keep).map((r, n) => `<tr><td>${n + 1}</td><td>${X(r.v0)}–${X(r.v1)}</td><td>${X(r.u0)}–${X(r.u1)}</td><td>${fmtD(X(r.v1) - X(r.v0))}×${fmtD(X(r.u1) - X(r.u0))}</td><td>${r.w === 2 ? T(`全部（${fmtD(st)}）`, `through (${fmtD(st)})`) : r.w === 1 ? T(`図の手前側の半分（${fmtD(st / 2)}）`, `front half (${fmtD(st / 2)})`) : T(`図の裏側の半分（${fmtD(st / 2)}）`, `back half (${fmtD(st / 2)})`)}</td></tr>`).join('') + `</table></div>${strong(t)}</section>`).join('') + '</div>';
    cutDlg.querySelector('.help-close').addEventListener('click', closeCutDlg);
    cutDlg.querySelectorAll('[data-show]').forEach(b => b.addEventListener('click', () => { closeCutDlg(); setCutView('cut', +b.dataset.show); }));
  }
  function openCutDlg() { cutDlgFrom = document.activeElement; cutDlg.hidden = false; fillCutDlg(); cutDlg.querySelector('.help-close').focus(); }
  function closeCutDlg() { if (cutDlg.hidden) return; cutDlg.hidden = true; const b = cutBox.querySelector('.ct-open'); if (b && cutDlgFrom) b.focus(); cutDlgFrom = null; }
  cutDlg.addEventListener('click', e => { if (e.target === cutDlg) closeCutDlg(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !cutDlg.hidden) { e.stopPropagation(); closeCutDlg(); } }, true);

  // colours: earthquake result (relative displacement at the joints) when there is one, else the static mechanism
  function paint() {
    if (!A) { if (stepArrow) stepArrow.visible = false; return; }
    const NV = A.NV, NE = A.NE;
    const col = A.g.getAttribute('color').array, ecol = A.eg.getAttribute('color').array;
    const rel = state.showWeak && !state.levelOff ? quakeRel() : null, w = rel || !staticBox.open || state.levelOff ? null : weakSet();
    const tmp = new THREE.Color(), tmpE = new THREE.Color(), plan = state.cutView === 'cut' && !(Q.t && Q.t.length) ? curPlan() : null;
    A.order.forEach((pi, n) => {
      tmp.copy(WOOD).multiplyScalar(BODY_TONES[A.bodies[pi] % BODY_TONES.length]); tmpE.copy(EDGE);
      if (plan) { const t = plan.typeOf[pi]; if (t >= 0 && (state.cutType < 0 || state.cutType === t)) tmp.copy(TYPE_COL[t % TYPE_COL.length]); else if (state.cutType >= 0) tmp.lerp(WHITE, 0.45); }
      else if (rel) { if (rel[pi] > 0.5) { relColor(rel[pi], tmp); if (rel[pi] > 10) tmpE.copy(EDGE_W); } }
      else if (w && w[pi] > 0.35) { const t = Math.min(1, (w[pi] - 0.35) / 0.4); tmp.lerp(WEAK, (0.35 + 0.65 * t) * 0.6); tmpE.lerp(EDGE_W, t * 0.6); }
      for (let k = 0; k < NV; k++) { const o = 3 * (n * NV + k); col[o] = tmp.r; col[o + 1] = tmp.g; col[o + 2] = tmp.b; }
      for (let k = 0; k < NE; k++) { const o = 3 * (n * NE + k); ecol[o] = tmpE.r; ecol[o + 1] = tmpE.g; ecol[o + 2] = tmpE.b; }
    });
    const nAll = A.order.length;
    if (state.buildStep > 0 && state.buildStep < nAll) {       // the panel just placed
      const n = state.buildStep - 1, hc = new THREE.Color(0x4f86e8);
      for (let k = 0; k < NV; k++) { const o = 3 * (n * NV + k); col[o] = hc.r; col[o + 1] = hc.g; col[o + 2] = hc.b; }
    }
    A.g.getAttribute('color').needsUpdate = true; A.eg.getAttribute('color').needsUpdate = true;
    A.g.setDrawRange(0, state.buildStep * NV); A.eg.setDrawRange(0, state.buildStep * NE);
    updateStepArrow();
    const si = stepInfoText(), box = $('buildStepInfo');
    if (si) { box.hidden = false; box.innerHTML = esc(si.main) + (si.warn ? ` · <span class="warn">${esc(si.warn)}</span>` : ''); box.style.bottom = state.sectionCut ? '132px' : '78px'; } else box.hidden = true;
    applySection();
  }

  // section: a vertical cut plane across X or Y at an adjustable position; cut faces show dark
  function applySection() {
    const on = state.sectionCut;
    let lo, hi;
    if (A) { const e = A.extMM, k = state.secAxis === 'x' ? 0 : 1; const p0 = A.map(e.loMM[0], e.loMM[1], e.loMM[2]), p1 = A.map(e.hiMM[0], e.hiMM[1], e.hiMM[2]); lo = Math.min(p0[k === 0 ? 0 : 2], p1[k === 0 ? 0 : 2]); hi = Math.max(p0[k === 0 ? 0 : 2], p1[k === 0 ? 0 : 2]); }
    else if (blockGroup && blockGroup.children.length) { const b = new THREE.Box3().setFromObject(blockGroup); const k = state.secAxis === 'x' ? 'x' : 'z'; lo = b.min[k] - assemblyGroup.position[k]; hi = b.max[k] - assemblyGroup.position[k]; }
    else { lo = -1; hi = 1; }
    const c = lo + (hi - lo) * state.secPos;
    // plane in world space (group may be shifted in the builder); keep the part on the far side of the camera's view
    if (state.secAxis === 'x') clipPlane.set(new THREE.Vector3(-1, 0, 0), c + assemblyGroup.position.x);
    else clipPlane.set(new THREE.Vector3(0, 0, -1), c + assemblyGroup.position.z);
    const planes = on ? [clipPlane] : [];
    SEC.plane.set(clipPlane.normal.x, clipPlane.normal.y, clipPlane.normal.z, clipPlane.constant); SEC.group.copy(assemblyGroup.position);
    if (A) { A.mesh.material.clippingPlanes = planes; A.edges.material.clippingPlanes = planes; A.cut.material.clippingPlanes = planes; A.cut.visible = on; if (A.ovl) A.ovl.children.forEach(o => { o.material.clippingPlanes = planes; }); if (A.shared) A.shared.children.forEach(o => { o.material.clippingPlanes = planes; }); }
    if (blockGroup) Object.values(blockMats).concat([blockEdgeMat, activeEdgeMat, ifaceMats.band, ifaceMats.ghost, ifaceMats.line]).forEach(m => { m.clippingPlanes = planes; m.clipShadows = true; });
    sectionBar.hidden = !on;
  }

  // ------------------------------------------------------------------ static (reference) analysis
  const provider = () => current && current.provider;
  function currentLambda() { const p = provider(); return p ? p.lambda(state.friction, curGK(), state.direction) : null; }
  function fixedLambda() { const p = provider(); return p ? p.lambda(state.friction, 'fixed', state.direction) : null; }
  function currentMech() { const p = provider(); return p ? p.mech(state.friction, curGK(), state.direction) : null; }
  function classify(mech, lam) {
    if (!mech || !mech.length || !lam) return null;
    const mag = mech.map(r => Math.hypot(r[0], r[1], r[2]) + Math.hypot(r[3], r[4], r[5])), mx = Math.max(...mag, 1e-9);
    const moving = mag.filter(x => x / mx > 0.35).length / mech.length;
    if (!state.fixed && lam >= state.ground * Math.cos(Math.PI / 8) - 0.002 && moving > 0.8) return { key: 'slide', global: true, label: T('全体が滑る', 'Whole form slides') };
    if (moving > 0.9) return { key: 'tip', global: true, label: T('全体が転倒', 'Whole form overturns') };
    return { key: 'local', global: false, label: T('部分的に崩壊', 'Local collapse') };
  }

  // ------------------------------------------------------------------ earthquake (time history, dyn.js in the worker)
  const LEVELS = [{ I: 4.75, ja: '5弱', en: '5 Lower' }, { I: 5.25, ja: '5強', en: '5 Upper' }, { I: 5.75, ja: '6弱', en: '6 Lower' }, { I: 6.25, ja: '6強', en: '6 Upper' }, { I: 6.75, ja: '7', en: '7' }];
  LEVELS.forEach(L => Object.defineProperty(L, 'label', { get: () => T(L.ja, L.en) }));
  const shindoName = L => T('震度' + L.ja, 'Intensity ' + L.en);
  const GRADES = [{ ja: '無被害', en: 'No damage', color: '#73c575' }, { ja: '軽微', en: 'Minor', color: '#a9c95a' }, { ja: '損傷', en: 'Damaged', color: '#e59a24' }, { ja: '倒壊の恐れ', en: 'Risk of collapse', color: '#eb4721' }];
  GRADES.forEach(G => Object.defineProperty(G, 'label', { get: () => T(G.ja, G.en) }));
  const RECS = window.FH_RECORDS || [];
  const recOf = key => RECS.find(r => r.key === key);
  const shortRec = r => (T({ std: '標準の揺れ' }, { std: 'Standard motion' })[r.key] || r.key);
  const REC_EN = { kobe: ['1995 Southern Hyogo (Great Hanshin) earthquake, M7.3', 'Kobe, JMA Kobe station'], kumamoto: ['2016 Kumamoto earthquake (main shock), M7.3', 'Kasuga, Nishi-ku, Kumamoto (JMA)'],
    noto: ['2024 Noto Peninsula earthquake, M7.6', 'Fugeshi-machi, Wajima (JMA)'], tohoku: ['2011 Tohoku earthquake (Great East Japan earthquake), M9.0', 'Furukawa, Osaki (JMA)'] };
  const recName = r => T(r.name, (REC_EN[r.key] || [r.en])[0]), recSite = r => T(r.site, (REC_EN[r.key] || ['', 'shaped to the Japanese building-code design spectrum'])[1]);
  const quakeCache = new Map();          // condition key -> result (preliminary analysis: hull-corner contact points)
  const fineCache = new Map(), fineReplay = new Map();   // detailed analysis (contact faces cut 3×3): result and frames
  const FINE_SUB = 3;
  const muGNow = () => state.fixed ? 3.0 : state.ground;
  const condKey = (rec, I) => [current && current.parts ? partsSig(current.parts) : '-', panelKey(), state.friction.toFixed(2), state.fixed ? 'fixed' : state.ground.toFixed(1), state.direction, state.clear.toFixed(2), state.screws, rec, I].join('|');
  const isDefaultSettleCond = () => Math.abs(state.friction - 0.4) <= 1e-6 && !state.fixed && Math.abs(state.ground - 0.4) <= 1e-6 && Math.abs(state.clear - 0.5) <= 1e-6 && state.screws === 0;
  const loadedDyn = {};
  function loadDyn(key) {
    window.FH_DYN = window.FH_DYN || {};
    if (window.FH_DYN[key]) return Promise.resolve(window.FH_DYN[key]);
    if (!(D.dynPrecomputed || []).includes(key)) return Promise.resolve(null);
    if (!loadedDyn[key]) loadedDyn[key] = new Promise(res => { const sc = document.createElement('script'); sc.src = 'dyn_' + key + '.js'; sc.onload = () => res(window.FH_DYN[key] || null); sc.onerror = () => res(null); document.head.appendChild(sc); });
    return loadedDyn[key];
  }
  function precomputedQuake(rec, I) {
    const T = window.FH_DYN && window.FH_DYN[panelKey()];
    const pk = current && presetKey(current.sel);
    if (!T || !pk || !isDefaultSettleCond() || state.direction !== 0) return undefined;
    const F = T[pk]; if (!F) return undefined;
    return F.free && F.free[rec] ? F.free[rec][I.toFixed(2)] : undefined;
  }
  function settleInfo() {
    const T = window.FH_DYN && window.FH_DYN[panelKey()];
    const pk = current && presetKey(current.sel);
    if (!T || !pk || !isDefaultSettleCond()) return null;
    return T[pk] ? T[pk].settle : null;
  }
  function quakeResult(rec, I) { const k = condKey(rec, I); return fineCache.get(k) || quakeCache.get(k) || precomputedQuake(rec, I) || null; }
  const isFine = (rec, I) => fineCache.has(condKey(rec, I));
  const fineDone = () => !!(current && current.parts) && LEVELS.every(L => isFine(state.rec, L.I));
  function maxSafeLevel(rec) {
    const st = settleInfo(); if (st && st.grade === 3) return { text: T('自重で崩れる恐れ', 'May fail under its own weight'), idx: -2 };
    const rs = LEVELS.map(L => quakeResult(rec, L.I));
    const ff = rs.findIndex(r => r && r.grade === 3);
    if (ff === 0) return { text: T('5弱未満', 'below 5 Lower'), idx: -1 };
    if (ff > 0) return rs.slice(0, ff).every(r => r) ? { text: LEVELS[ff - 1].label, idx: ff - 1 } : { text: LEVELS[ff - 1].label + '?', idx: ff - 1, partial: true };
    if (rs.every(r => r)) return { text: '7', idx: 4, all: true };
    const known = rs.map((r, i) => r ? i : -1).filter(i => i >= 0);
    return known.length ? { text: T(LEVELS[Math.max(...known)].label + '以上', LEVELS[Math.max(...known)].label + ' or more'), idx: Math.max(...known), partial: true } : null;
  }

  const quakePool = makeWorkerPool(), batchPool = makeWorkerPool();
  const batchBtn = $('batchBtn') || document.createElement('button');   // replaced by the Analyse button
  let batch = null;      // {rec, todo:[levels], done, cond0}
  function batchLabel() {
    if (batch) return T(`計算中… ${batch.done}/${batch.total}（押すと中止）`, `Computing… ${batch.done}/${batch.total} (click to stop)`);
    return T('全部の震度を計算する', 'Compute every intensity');
  }
  async function runBatch() {
    if (batch) { batchPool.cancel(); batch = null; batchBtn.textContent = batchLabel(); return; }
    if (!current || !current.parts || !current.parts.length) return;
    const rec = state.rec, todo = LEVELS.filter(L => !quakeResult(rec, L.I));
    if (!todo.length) return;
    const parts = current.parts, mine = { rec, total: todo.length, done: 0 }; batch = mine; batchBtn.textContent = batchLabel();
    for (const L of todo) {
      const cond = condKey(rec, L.I);
      try {
        const res = await batchPool.call({ type: 'quake', noFrames: true, parts, panel: [state.panel.a, state.panel.t], mu: state.friction, muG: muGNow(), mat: { clear: state.clear / 1000, screwsPerPair: state.screws }, rec, I: L.I, angle: state.direction });
        if (batch !== mine) return;
        quakeCache.set(cond, res); mine.done++; batchBtn.textContent = batchLabel(); updateUI();
      } catch (e) { if (batch === mine) { batch = null; batchBtn.textContent = batchLabel(); } return; }
    }
    if (batch === mine) { batch = null; batchBtn.textContent = batchLabel(); updateUI(); }
  }
  batchBtn.addEventListener('click', runBatch);
  function stopBatch() { if (batch) { batchPool.cancel(); batch = null; batchBtn.textContent = batchLabel(); } }

  // ------------------------------------------------------------------ “Analyse”: everything for this form, on this computer's CPU
  // 1) the static limit for every condition the sliders offer (4 ground cases × 5 panel frictions × 8 directions), and
  // 2) the shaking at every intensity for the current settings (kept frame by frame, so “Play simulation” replays at once).
  // Work is spread over the CPU cores. The limit never drops when a friction rises, so where it is equal at a lower and at a
  // higher friction it is the same at every point in between, and that LP is skipped (same rule as tools/precompute_m2.py).
  const ANA_GK = ['g0.4', 'free', 'g0.8', 'fixed'];       // ascending ground friction
  const anaTables = new Map(), replayCache = new Map();
  const anaKeyOf = parts => partsSig(parts) + '|' + panelKey();
  const anaTable = parts => parts ? anaTables.get(anaKeyOf(parts)) || null : null;
  const anaBox = $('anaBox'), anaBtn = $('anaBtn'), anaBtnText = $('anaBtnText'), anaProg = $('anaProg'), anaBarFill = $('anaBarFill'), anaPct = $('anaPct'), anaEta = $('anaEta'), anaNote = noteBox($('anaNote'));
  let ana = null, anaErr = null;
  const PHONE = document.documentElement.classList.contains('phone') || document.documentElement.classList.contains('small');   // phone, landscape: quick analysis only, at most 3 workers
  const anaWorkers = () => Math.max(1, Math.min(PHONE ? 3 : 8, (navigator.hardwareConcurrency || 4) - 1));
  const presetStatic = () => !!(current && current.sel && state.mode === 'gallery' && presetKey(current.sel) && D.precomputed.includes(panelKey()));
  const staticReady = () => !!(current && current.parts && (presetStatic() || anaTable(current.parts)));
  const quakeReady = () => LEVELS.every(L => quakeResult(state.rec, L.I));
  function q8(mech) {                     // mechanism -> int8 base64, the format of the precomputed tables
    if (!mech) return null;
    let mx = 0; mech.forEach(r => r.forEach(x => { mx = Math.max(mx, Math.abs(x)); }));
    let s = ''; mech.forEach(r => r.forEach(x => { const q = mx ? Math.max(-127, Math.min(127, Math.round(x / mx * 127))) : 0; s += String.fromCharCode(q & 255); }));
    return btoa(s);
  }
  function compactT(T) {                  // what is saved with a form: keep it small (mechanisms for friction 0.4 only if needed)
    if (JSON.stringify(T).length <= 120000) return T;
    const out = {}; for (const gk in T) { out[gk] = {}; for (const mu in T[gk]) out[gk][mu] = { lam: T[gk][mu].lam, mech: Math.abs(+mu - 0.4) < 1e-9 ? T[gk][mu].mech : {} }; }
    return JSON.stringify(out).length <= 120000 ? out : Object.fromEntries(Object.entries(out).map(([gk, G]) => [gk, Object.fromEntries(Object.entries(G).map(([mu, v]) => [mu, { lam: v.lam, mech: {} }]))]));
  }
  async function persistAnalysis(parts, T) {
    const sel = current && current.sel; if (state.mode !== 'gallery' || !sel || presetKey(sel)) return;    // Build mode: saved together with the form
    const f = Store.get(sel.owner, sel.id); if (!f || !f.data.parts || partsSig(f.data.parts) !== partsSig(parts)) return;
    const analysis = Object.assign({}, f.data.analysis || {}, { [panelKey()]: { sig: partsSig(parts), T: compactT(T) } });
    try { await Store.save(f.id, Object.assign({}, f.data, { analysis }), f.owner); } catch (e) { /* view only: kept for this session */ }
  }
  function cancelAnalysis() { if (!ana) return; const r = ana; ana = null; r.cancelled = true; clearInterval(r.timer); r.pools.forEach(p => p.cancel()); }
  // fine = false: preliminary analysis (fast); fine = true: detailed analysis of the shaking only (contact faces cut 3×3, about 4–7× the time)
  async function runAnalysis(fine) {
    if (ana) { cancelAnalysis(); updateUI(); return; }
    if (!current || !current.parts || !current.parts.length) return;
    anaErr = null;
    const parts = current.parts, sig = partsSig(parts), key = anaKeyOf(parts), panel = [state.panel.a, state.panel.t], pkey = panelKey();
    const needStatic = fine && !staticReady(), rec = state.rec;   // the static limit is part of the detailed analysis only
    const quakeMsg = { type: 'quake', parts, panel, mu: state.friction, muG: muGNow(), mat: { clear: state.clear / 1000, screwsPerPair: state.screws }, rec, angle: state.direction, sub: fine ? FINE_SUB : 0, prelim: !fine };
    const demQ = LEVELS.filter(L => fine ? !isFine(rec, L.I) : !quakeResult(rec, L.I)).map(L => ({ L, cond: condKey(rec, L.I) })).reverse();   // strongest first: they run longest
    if (!needStatic && !demQ.length) return;
    const WD = 6;            // weight of one shaking run against one LP solve, for the progress bar only
    const run = { fine: !!fine, cancelled: false, pools: Array.from({ length: anaWorkers() }, () => makeWorkerPool()), started: performance.now(), sig, pkey, done: 0, partial: new Map(),
      total: demQ.length * WD + (needStatic ? ANA_GK.length * MUS.length * DIRS.length : 0), err: null };
    ana = run; run.timer = setInterval(renderAna, 250); updateUI();
    const K = ANA_GK.map(() => MUS.map(() => ({})));       // K[ground][friction][direction] = {lam, mech}
    const WAVES = [[[0, 0], [4, 3]], [[4, 0], [0, 3]], [[0, 1], [0, 2], [4, 1], [4, 2], [2, 0], [2, 3]], [[2, 1], [2, 2], [1, 0], [3, 0], [1, 3], [3, 3]], [[1, 1], [1, 2], [3, 1], [3, 2]]];  // [friction, ground]
    let wave = -1, queue = [], lpBusy = 0; const waiters = [];
    const known = (mi, gi, d) => {          // equal limits below and above (in friction and in ground friction) fix this point
      let lo = null, hi = null, src = null;
      for (let g = 0; g < ANA_GK.length; g++) for (let m = 0; m < MUS.length; m++) {
        const r = K[g][m][d]; if (!r || r.lam == null || isNaN(r.lam)) continue;
        if (m <= mi && g <= gi && (lo == null || r.lam > lo)) { lo = r.lam; src = r; }
        if (m >= mi && g >= gi && (hi == null || r.lam < hi)) hi = r.lam;
      }
      return lo != null && hi != null && hi - lo <= 1e-6 * Math.max(1, Math.abs(hi)) ? src : null;
    };
    const next = () => {
      if (run.cancelled) return null;
      if (demQ.length) return { dem: demQ.shift() };
      if (!needStatic) return null;
      for (;;) {
        while (queue.length) {
          const [mi, gi, d] = queue.shift(), src = known(mi, gi, d);
          if (src) { K[gi][mi][d] = { lam: src.lam, mech: src.mech }; run.done++; continue; }
          return { lp: [mi, gi, d] };
        }
        if (lpBusy) return 'wait';
        if (wave + 1 >= WAVES.length) return null;
        wave++; for (const [mi, gi] of WAVES[wave]) for (const d of DIRS) if (!K[gi][mi][d]) queue.push([mi, gi, d]);
      }
    };
    const loop = async pool => {
      for (;;) {
        const t = next();
        if (t == null) return;
        if (t === 'wait') { await new Promise(r => waiters.push(r)); continue; }
        if (t.dem) {
          const { L, cond } = t.dem, fr = { t: [], f: [], rel: [], com: null, n: 0, nc: 0, dur: 0, dt: 0 };
          const res = await pool.call(Object.assign({}, quakeMsg, { I: L.I }), m => {
            if (m.kind === 'init') Object.assign(fr, { com: m.com, n: m.n, nc: m.nc, dur: m.dur, dt: m.dt });
            else if (m.kind === 'frames') { const n7 = 7 * fr.n; m.t.forEach((tt, i) => { fr.t.push(tt); fr.f.push(m.f.subarray(i * n7, (i + 1) * n7)); fr.rel.push(m.rel.subarray(i * fr.n, (i + 1) * fr.n)); }); }
            else if (m.kind === 'p') run.partial.set(cond, Math.max(0, Math.min(1, m.p)) * WD);
          });
          if (run.cancelled) return;
          run.partial.delete(cond); run.done += WD; fr.result = res;
          if (fine) { res.fine = true; fineCache.set(cond, res); fineReplay.set(cond, fr); } else { quakeCache.set(cond, res); replayCache.set(cond, fr); }
          updateUI();
        } else {
          const [mi, gi, d] = t.lp; lpBusy++;
          let r; try { r = await pool.call({ type: 'analyze', parts, sig, panel, mu: MUS[mi], muGround: gVal(ANA_GK[gi]), dirs: [d] }); }
          finally { lpBusy--; while (waiters.length) waiters.shift()(); }
          if (run.cancelled) return;
          const o = r[d] || { lam: NaN, mech: null };
          K[gi][mi][d] = { lam: o.lam, mech: q8(o.mech) }; run.done++;
        }
      }
    };
    try { await Promise.all(run.pools.map(loop)); }
    catch (e) { if (!run.cancelled) run.err = engineError(e); }
    if (ana !== run) return;                                 // cancelled
    cancelAnalysis();
    if (run.err) { anaErr = run.err; updateUI(); return; }
    if (needStatic) {
      const T = {};
      ANA_GK.forEach((gk, gi) => { T[gk] = {}; MUS.forEach((mu, mi) => { const lam = {}, mech = {};
        DIRS.forEach(d => { const r = K[gi][mi][d]; lam[d] = r && r.lam != null && !isNaN(r.lam) ? +r.lam.toFixed(4) : null; mech[d] = r ? r.mech : null; });
        T[gk][mu] = { lam, mech }; }); });
      anaTables.set(sig + '|' + pkey, T);
      if (current && current.parts && partsSig(current.parts) === sig) persistAnalysis(parts, T);
    }
    if (!staticBox.open) staticBox.open = true;
    updateUI();
  }
  const anaFineBtn = $('anaFineBtn'), anaFineText = $('anaFineText'), anaFineWarn = $('anaFineWarn'), anaFineWarnText = $('anaFineWarnText');
  function setAnaBtn(btn, txt, el, { running = false, disabled = false, done = false } = {}) {
    el.textContent = txt; btn.disabled = disabled || done;
    btn.classList.toggle('shaking', running); btn.classList.toggle('idle-off', disabled && !done);
  }
  function renderAna() {
    const has = !!(current && current.parts && current.parts.length);
    if (ana && (!has || partsSig(current.parts) !== ana.sig || panelKey() !== ana.pkey)) cancelAnalysis();   // the form changed: stop
    anaBox.hidden = !has; anaBtn.hidden = !has; if (!has) return;
    const sr = staticReady(), prelimDone = quakeReady(), allFine = sr && fineDone();
    const L1 = T('仮解析', 'Quick analysis'), L2 = T('本解析', 'Detailed analysis');
    anaFineWarn.hidden = allFine || PHONE; anaFineBtn.hidden = PHONE;
    anaFineWarnText.textContent = T('本解析は時間がかかります（形により数分〜1時間以上）。計算中はパソコンのCPUをほぼすべて使うため、ほかの作業が重くなったりファンが回ったりします。ノートパソコンは電源につないで実行してください。',
      'The detailed analysis takes a long time (minutes to over an hour, depending on the form) and uses nearly all of the computer\'s CPU while it runs: other work slows down and the fans may spin up. Plug a laptop in before starting.');
    if (ana) {
      showBasis(false);
      const part = [...ana.partial.values()].reduce((a, b) => a + b, 0), p = Math.min(1, (ana.done + part) / ana.total), el = (performance.now() - ana.started) / 1000;
      const eta = p > 0.03 && el > 3 ? el / p * (1 - p) : null;
      const fmt = s => s < 90 ? T(`${Math.max(1, Math.ceil(s))}秒`, `${Math.max(1, Math.ceil(s))} s`) : T(`${Math.ceil(s / 60)}分`, `${Math.ceil(s / 60)} min`);
      anaProg.hidden = false; anaBarFill.style.width = (p * 100).toFixed(1) + '%'; anaPct.textContent = Math.floor(p * 100) + '%';
      anaEta.textContent = eta != null ? T(`残り約${fmt(eta)}`, `about ${fmt(eta)} left`) : T('残り時間を見積もっています…', 'Estimating the time left…');
      const stop = T('やめる', 'Stop');
      if (ana.fine) { setAnaBtn(anaFineBtn, stop, anaFineText, { running: true }); setAnaBtn(anaBtn, prelimDone ? T('仮解析済み', 'Quick done') : L1, anaBtnText, { disabled: !prelimDone, done: prelimDone }); }
      else { setAnaBtn(anaBtn, stop, anaBtnText, { running: true }); setAnaBtn(anaFineBtn, L2, anaFineText, { disabled: true }); }
      anaNote.textContent = ana.fine ? T('本解析中です。終わった震度から順に表の結果が本解析に置き換わります（●の付いた震度）。途中でやめても、終わった震度の結果は残ります。', 'Detailed analysis running. Each intensity in the table is replaced by the detailed result as it finishes (marked ●). Stopping keeps the finished ones.')
        : T('仮解析中です。終わった震度から順に下の表に出ます。', 'Quick analysis running. Intensities appear in the table below as they finish.');
      return;
    }
    anaProg.hidden = true;
    setAnaBtn(anaBtn, prelimDone ? T('仮解析済み', 'Quick done') : L1, anaBtnText, { done: prelimDone || allFine });
    setAnaBtn(anaFineBtn, allFine ? T('本解析済み', 'Detailed done') : L2, anaFineText, { done: allFine });
    const err = anaErr ? T('解析できませんでした：', 'The analysis failed: ') + anaErr : '';
    if (allFine) { anaNote.textContent = err; showBasis(true); }
    else if (prelimDone) {
      anaNote.textContent = err || (PHONE ? T('表の結果は仮解析（速さ重視の大まかな計算）です。判定が1段階厳しめに出ることがあり、ずれ量などの数値は大きく違うことがあります。正確な本解析とゆっくり押したときの限界は、パソコン版で計算できます。', 'The table shows the quick analysis (a rough, fast calculation). A grade may come out one step worse, and values such as the slip can differ a lot. The accurate detailed analysis and the slow-push limit can be computed on a computer.')
        : T('表の結果は仮解析（速さ重視の大まかな計算）です。判定が1段階厳しめに出ることがあり、ずれ量などの数値は本解析と大きく違うことがあります。ゆっくり押したときの限界（参考）は本解析で計算します。', 'The table shows the quick analysis (a rough, fast calculation). A grade may come out one step worse, and values such as the slip can differ a lot from the detailed analysis. The slow-push limit (reference) is computed by the detailed analysis.'));
      showBasis(true);
    } else { anaNote.textContent = err; showBasis(false); }
  }
  anaBtn.addEventListener('click', () => runAnalysis(false));
  anaFineBtn.addEventListener('click', () => runAnalysis(true));

  // ---- “解析の根拠と指標”: what the analysis did, the standards and values it rests on, and this form's results
  const anaBasis = $('anaBasis'), anaBasisBody = $('anaBasisBody');
  function showBasis(on) {
    anaBasis.hidden = !on; if (!on) return;
    const html = basisHTML(); if (anaBasisBody.innerHTML !== html) anaBasisBody.innerHTML = html;
  }
  function basisHTML() {
    const pp = metric.panel, tmm = state.panel.t, n = current && current.parts ? current.parts.length : 0, hc = n ? hangCount() : null;
    const rec = recOf('std'), sc = L => Math.pow(10, (L.I - rec.I) / 2);
    const gk = gkFor(state.fixed, state.ground), p = provider();
    const lam = (g, d) => { const v = p ? p.lambda(state.friction, g, d) : null; return v == null || isNaN(v) ? null : v; };
    const lams = DIRS.map(d => lam(gk, d)).filter(v => v != null), lamMin = lams.length ? Math.min(...lams) : null;
    const f2 = v => v == null ? '—' : v.toFixed(2);
    const gkTxt = gk === 'fixed' ? T('基礎に固定', 'anchored') : T(`地面の摩擦${gVal(gk).toFixed(1)}`, `ground friction ${gVal(gk).toFixed(1)}`);
    const gradeSym = ['○', '△', '▲', '×'];
    const nFine = LEVELS.filter(L => isFine(state.rec, L.I)).length;
    const stageTxt = nFine === LEVELS.length ? '本解析' : nFine ? `本解析 ${nFine}／${LEVELS.length} 震度、残りは仮解析` : '仮解析（ギャラリーの3つの形は、本来の硬さ・30秒で事前計算した値）';
    const stageTxtEn = nFine === LEVELS.length ? 'detailed analysis' : nFine ? `detailed for ${nFine} of ${LEVELS.length} intensities, quick for the rest` : 'quick analysis (the three gallery forms show values precomputed at the real stiffness over 30 s)';
    const rows = LEVELS.map(L => { const r = quakeResult(state.rec, L.I); return `<tr><td>${esc(L.label)}</td><td>${Math.round(rec.pgaH * sc(L))} / ${Math.round((rec.pgaV || 0) * sc(L))}</td><td title="${r ? esc(GRADES[r.grade].label) : ''}">${r ? gradeSym[r.grade] : '—'}</td><td>${r ? r.joint.toFixed(1) : '—'}</td><td>${r ? Math.round(r.slide) : '—'}</td></tr>`; }).join('');
    const cond = T(`${state.fixed ? '基礎に固定' : `地面に置いただけ（地面の摩擦${state.ground.toFixed(1)}）`}、パネルどうしの摩擦${state.friction.toFixed(2)}、揺れの向き${state.direction}°、すき間 各面${state.clear}mm、ビス${state.screws ? '各接合1本' : 'なし'}`,
      `${state.fixed ? 'anchored' : `resting on the ground (ground friction ${state.ground.toFixed(1)})`}, panel friction ${state.friction.toFixed(2)}, direction ${state.direction}°, play ${state.clear} mm per face, ${state.screws ? 'one screw per joint' : 'no screws'}`);
    if (LANG === 'en') return `
      <h4>This form</h4><p>${n} panels of ${fmtD(pp[0])}×${fmtD(pp[1])}×${fmtD(pp[2])} mm${hc ? `, ${(hc.mass / 1000).toFixed(1)} t in all` : ''}. Conditions: ${esc(cond)}.</p>
      <table class="basis-table"><tr><th>JMA</th><th>gal H/Z</th><th>Grade</th><th>Slip</th><th>Slide</th></tr>${rows}</table><p class="basis-cap">Peak ground acceleration horizontal / Z (gal); largest slip between panels and sliding of the whole form (mm). ○ no damage, △ minor, ▲ damaged, × risk of collapse.</p>
      <p>Slow push (static limit): ${f2(lamMin)} × weight in the weakest direction (${esc(gkTxt)}), ${f2(fixedLambda())} when anchored.</p>
      <h4>1. Shaking over time (judgement)</h4><ul>
        <li>Method: discrete element method (DEM). Every panel is a rigid body with 6 degrees of freedom; the finger joints touch through contact points with springs, damping and Coulomb friction (static/kinetic 0.75). The ground motion is applied as inertial forces for 30 s.</li>
        <li>Two stages: the quick analysis is a rough calculation meant to finish in seconds. It puts contact points only at the corners of each contact patch, makes the contact springs 1/10 as stiff to allow a longer time step (0.8 of the stability limit), computes only the first 12 s of the record (the peak is at 5.6 s) and stops 1 s after a collapse; it does not compute the slow-push limit. On two forms and seven conditions its grade matched the detailed analysis in six and was one step worse in one. The detailed analysis puts contact points on a 3×3 grid on every contact face (about 8×), keeps the real stiffness, computes all 30 s at 0.5 of the limit and also computes the slow-push limit; it stays within 10% of the finest run (4×4) in maximum slip. Results in this table: ${stageTxtEn}.</li>
        <li>Panel: structural insulated panel, 12 mm OSB skins (density 640 kg/m³, JAS structural panel; in-plane E 3.5 GPa and strength 15 MPa after EN 12369-1 OSB/3) on an EPS 100 core (20 kg/m³; compressive stress at 10 % ≥ 100 kPa, EN 13163). Faces bear on the EPS, which yields at 0.85 × CS(10) and is crushed permanently; edges bear on the OSB.</li>
        <li>Friction: panel to panel ${state.friction.toFixed(2)} (default 0.40, wood on wood); ground ${state.fixed ? 'anchored' : state.ground.toFixed(1)} (default 0.4, timber on concrete, EN 1995-2). Play of ${state.clear} mm per face for hand-cut joints. ${state.screws ? 'One wood screw per joint (Kser after EN 1995-1-1).' : 'No screws: panels are held only by contact and friction.'}</li>
        <li>Grades: ○ No damage – slip between panels under 2 mm; △ Minor – slip over 2 mm or rocking uplift over 5 mm; ▲ Damaged – slip over 10 mm, residual slip over 5 mm, or EPS crushed over 5 mm; × Risk of collapse – a finger joint comes out by more than half the thickness (${tmm / 2} mm). Sliding of the whole form on the ground is reported separately.</li>
        <li>Weak-point colour: the largest slip of each panel against its neighbours (2 / 10 / 60 mm steps). Floor panels lying on the ground do not take the slip of the panels standing on them.</li></ul>
      <h4>2. Ground motion</h4><ul>
        <li>Horizontal X and Y: one standard simulated motion fitted to the design spectrum of the Japanese building code (MOC Notification No. 1461, 2000).</li>
        <li>Vertical Z: shape of the Eurocode 8 vertical spectrum (EN 1998-1 3.2.2.3, Type 1) at 2/3 of the horizontal level (customary V/H in Japanese practice); peak about 0.65 of the horizontal.</li>
        <li>Scaled so that the JMA instrumental intensity (computed from all three components with the JMA method) sits in the middle of each class: 5 Lower 4.75, 5 Upper 5.25, 6 Lower 5.75, 6 Upper 6.25, 7 6.75.</li></ul>
      <h4>3. Slow push (static limit, reference)</h4><ul>
        <li>Lower-bound limit analysis by linear programming (HiGHS): rigid panels, contacts that only push (no tension) with Coulomb friction. The sideways force is raised in proportion to each panel's weight until no balanced set of contact forces exists; the result is that force as a fraction of the weight.</li>
        <li>Computed for 8 directions × 5 panel frictions (0.2–0.6) × 4 ground conditions; values in between are interpolated. It can overrate friction-held panels, so the judgement uses the shaking above.</li></ul>
      <h4>Limits</h4><p>No shaking-table test has been made yet. Rigid panels, idealised contacts and a single standard motion are simplifications; real earthquakes of the same intensity differ. A structural engineer should check any real building.</p>`;
    return `
      <h4>この形</h4><p>パネル${n}枚（${fmtD(pp[0])}×${fmtD(pp[1])}×${fmtD(pp[2])}mm）${hc ? `、重さ ${(hc.mass / 1000).toFixed(1)} t` : ''}。条件：${esc(cond)}。</p>
      <table class="basis-table"><tr><th>震度</th><th>gal 水平/Z</th><th>判定</th><th>ずれ</th><th>滑り</th></tr>${rows}</table><p class="basis-cap">地面の最大加速度（水平／Z、gal）、パネルどうしの最大のずれと形全体の滑り（mm）。○無被害・△軽微・▲損傷・×倒壊の恐れ。</p>
      <p>ゆっくり押したときの限界：最も弱い向きで自重の ${f2(lamMin)} 倍（${esc(gkTxt)}）、基礎に固定すると ${f2(fixedLambda())} 倍。</p>
      <h4>1. 地震の揺れ（判定に使う計算）</h4><ul>
        <li>方法：個別要素法（DEM）。パネル1枚ずつを6自由度の剛体とし、ほぞの接触点にばね・減衰・クーロン摩擦（動摩擦は静摩擦の0.75倍）を置いて、30秒間の地面の揺れを慣性力として与えます。</li>
        <li>2段階の解析：仮解析は数秒で終わることを優先した大まかな計算で、接触点は接触面の角だけ、接触のばねを1/10の硬さにして時間刻みを大きくし（安定限界の0.8倍）、揺れの最初の12秒（最大の揺れは5.6秒）だけを計算し、倒壊したら1秒後で止めます。ゆっくり押したときの限界は計算しません。2つの形・7条件で、判定は6条件で本解析と一致、1条件で1段階厳しめでした。本解析は正確さ重視で、接触面を3×3に分けた格子点に接触点を置き（約8倍）、本来の硬さで30秒すべてを0.5倍の時間刻みで計算し、ゆっくり押したときの限界も計算します。本解析と最も細かい計算（4×4）の差は最大ずれで10%以内でした。この表の結果：${stageTxt}。</li>
        <li>パネル：OSB 12mm（密度640kg/m³、JAS構造用パネル。面内のヤング係数3.5GPa・強さ15MPaはEN 12369-1 OSB/3による）で EPS100（密度20kg/m³、10%圧縮応力100kPa以上、EN 13163）を挟んだ断熱パネル。面どうしの接触はEPSが受け、0.85×CS(10)で降伏してつぶれが残ります。小口どうしはOSBが受けます。</li>
        <li>摩擦：パネルどうし ${state.friction.toFixed(2)}（既定0.40、木どうし）、地面 ${state.fixed ? '固定' : state.ground.toFixed(1)}（既定0.4、木とコンクリート、EN 1995-2）。手加工のほぞを想定し、各面 ${state.clear}mm のすき間。${state.screws ? '各接合にビス1本（すべり係数はEN 1995-1-1による）。' : 'ビスなし：接触と摩擦だけで留まります。'}</li>
        <li>判定：○無被害＝パネルどうしのずれ2mm未満／△軽微＝ずれ2mm超、または浮き上がり5mm超／▲損傷＝ずれ10mm超、揺れのあとに残るずれ5mm超、またはEPSのつぶれ5mm超／×倒壊の恐れ＝ほぞが厚みの半分（${tmm / 2}mm）以上外れる。形全体が地面を滑る量は別に表示します。</li>
        <li>脆弱部の色：各パネルが隣のパネルとずれた最大の量（2・10・60mmで段階分け）。地面に置いた床パネルは、上に立つパネルのずれを受け持たないものとして色を付けます。</li></ul>
      <h4>2. 入力する揺れ</h4><ul>
        <li>水平X・Y：建築基準法の告示（平成12年建設省告示第1461号）の設計用スペクトルの形に合わせた標準の模擬地震動。</li>
        <li>上下Z：欧州の耐震規準 Eurocode 8（EN 1998-1 3.2.2.3、タイプ1）の上下動スペクトルの形で、強さは水平の2/3（日本の実務で慣用の比）。最大加速度は水平のおよそ0.65倍。</li>
        <li>気象庁の「計測震度の算出方法」（3方向の揺れから計算）で、各震度の真ん中（5弱4.75・5強5.25・6弱5.75・6強6.25・7 6.75）になるよう大きさを合わせています。</li></ul>
      <h4>3. ゆっくり押したときの限界（参考）</h4><ul>
        <li>線形計画法（HiGHS）による極限解析（下界定理）。パネルを剛体、接触は押す力（引張なし）とクーロン摩擦だけを伝えるものとし、各パネルの重さに比例する横向きの力を、釣り合う接触力が存在しなくなるまで増やします。値はそのときの横力と自重の比です。</li>
        <li>8方向 × パネルどうしの摩擦5段階（0.2〜0.6） × 地面4条件を計算し、その間は補間しています。摩擦だけで留まるパネルを強めに見積もることがあるため、判定には上の揺れの計算を使います。</li></ul>
      <h4>限界</h4><p>振動台での実験による確認はまだしていません。剛体・理想化した接触・1種類の標準の揺れによる簡略化を含み、同じ震度でも実際の地震では結果が変わります。実際に建てる前には、構造の専門家による確認が必要です。</p>`;
  }
  const Q = { job: null, cond: null, t: [], f: [], rel: [], com: null, dur: 0, dt: 0, playing: false, playT: 0, done: false, result: null, progress: 0, err: null, n: 0, started: 0 };
  function resetPose() {
    if (!A || !A.posed) return;
    A.g.getAttribute('position').array.set(A.basePos); A.eg.getAttribute('position').array.set(A.baseEPos);
    if (A.baseNorm) A.g.getAttribute('normal').array.set(A.baseNorm);
    if (A.baseCutNormal) A.g.getAttribute('cutNormal').array.set(A.baseCutNormal);
    if (A.baseCutOrigin) A.g.getAttribute('cutOrigin').array.set(A.baseCutOrigin);
    A.g.getAttribute('position').needsUpdate = true; A.eg.getAttribute('position').needsUpdate = true; A.g.getAttribute('normal').needsUpdate = true;
    A.g.getAttribute('cutNormal').needsUpdate = true; A.g.getAttribute('cutOrigin').needsUpdate = true;
    A.posed = false;
  }
  function stopQuake(keepResult) {
    if (Q.job) { quakePool.cancel(); Q.job = null; }
    Q.playing = false; Q.t = []; Q.f = []; Q.rel = []; Q.done = false; Q.cond = null; Q.err = null; Q.progress = 0; Q.dt = 0;
    if (!keepResult) Q.result = null;
    resetPose(); quakePlayer.hidden = true; setPlayIcon();
  }
  const stopShake = () => stopQuake();
  function setPlayIcon() { qpIcon.innerHTML = Q.playing ? '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>' : '<polygon points="6,4 20,12 6,20"/>'; }
  function startQuake() {
    if (!current || !current.parts || !current.parts.length) return;
    stopQuake(); stopBuildPlay(); state.buildStep = current.parts.length; state.levelOff = false;
    const L = LEVELS[state.level], cond = condKey(state.rec, L.I), rp = fineReplay.get(cond) || replayCache.get(cond);
    if (rp) {               // analysed already: play it back without computing
      Object.assign(Q, { cond, dur: rp.dur, started: performance.now(), playing: true, playT: 0, com: rp.com, n: rp.n, nc: rp.nc, dt: rp.dt, done: true, result: rp.result });
      Q.t = rp.t.slice(); Q.f = rp.f.slice(); Q.rel = rp.rel.slice();
      quakePlayer.hidden = false; setPlayIcon(); drawChart(); quakeStatusText(); updateUI(); return;
    }
    Object.assign(Q, { cond, dur: recOf(state.rec).dur, started: performance.now(), playing: true, playT: 0 });
    quakePlayer.hidden = false; setPlayIcon(); drawChart();
    const job = quakePool.call({ type: 'quake', parts: current.parts, panel: [state.panel.a, state.panel.t], mu: state.friction, muG: muGNow(), mat: { clear: state.clear / 1000, screwsPerPair: state.screws }, rec: state.rec, I: L.I, angle: state.direction }, m => {
      if (Q.job !== job) return;
      if (m.kind === 'init') { Q.com = m.com; Q.n = m.n; Q.dur = m.dur; Q.nc = m.nc; Q.dt = m.dt; }
      else if (m.kind === 'frames') { const n7 = 7 * Q.n; m.t.forEach((t, i) => { Q.t.push(t); Q.f.push(m.f.subarray(i * n7, (i + 1) * n7)); Q.rel.push(m.rel.subarray(i * Q.n, (i + 1) * Q.n)); }); }
      else if (m.kind === 'p') Q.progress = Math.max(0, m.p);
    });
    Q.job = job;
    job.then(res => { if (Q.job !== job) return; Q.job = null; Q.done = true; Q.result = res; quakeCache.set(cond, res); drawChart(); quakeStatusText(); updateUI(); })
      .catch(err => { if (Q.job !== job) return; Q.job = null; Q.err = err.message === 'cancelled' ? null : engineError(err); drawChart(); quakeStatusText(); updateUI(); });
    updateUI();
  }
  // pose every panel from a frame: displacement of the centre of mass + rotation (physics z-up -> display y-up)
  function poseFrame(idx) {
    if (!A || !Q.com || !Q.f[idx]) return;
    const NV = A.NV, NE = A.NE;
    const f = Q.f[idx], s = state.mag;
    const pos = A.g.getAttribute('position').array, epos = A.eg.getAttribute('position').array, nrm = A.g.getAttribute('normal').array;
    const cNorm = A.g.getAttribute('cutNormal').array, cOrig = A.g.getAttribute('cutOrigin').array;
    if (!A.baseNorm) A.baseNorm = nrm.slice();
    const q = new THREE.Quaternion(), m4 = new THREE.Matrix4();
    A.order.forEach((pi, n) => {
      const o = 7 * pi, c = A.map(Q.com[3 * pi] * 1000, Q.com[3 * pi + 1] * 1000, Q.com[3 * pi + 2] * 1000);
      const t = [f[o] * s, f[o + 2] * s, -f[o + 1] * s];
      q.set(f[o + 4], f[o + 6], -f[o + 5], f[o + 3]);
      if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      if (s !== 1) { const w = Math.max(-1, Math.min(1, q.w)), ang = 2 * Math.acos(w), sn = Math.sqrt(1 - w * w); if (sn > 1e-9) { const a2 = Math.min(ang * s, Math.PI) / 2; q.set(q.x / sn * Math.sin(a2), q.y / sn * Math.sin(a2), q.z / sn * Math.sin(a2), Math.cos(a2)); } }
      m4.makeRotationFromQuaternion(q); const e = m4.elements;
      const mv = (arr, base, cnt, rotOnly) => {
        for (let k = 0; k < cnt; k++) {
          const i3 = 3 * (n * cnt + k);
          const x = base[i3] - (rotOnly ? 0 : c[0]), y = base[i3 + 1] - (rotOnly ? 0 : c[1]), z = base[i3 + 2] - (rotOnly ? 0 : c[2]);
          arr[i3] = (rotOnly ? 0 : c[0] + t[0]) + e[0] * x + e[4] * y + e[8] * z;
          arr[i3 + 1] = (rotOnly ? 0 : c[1] + t[1]) + e[1] * x + e[5] * y + e[9] * z;
          arr[i3 + 2] = (rotOnly ? 0 : c[2] + t[2]) + e[2] * x + e[6] * y + e[10] * z;
        }
      };
      mv(pos, A.basePos, NV, false); mv(epos, A.baseEPos, NE, false); mv(nrm, A.baseNorm, NV, true);
      const p3 = 3 * n;
      const rnx = A.restCutN[p3], rny = A.restCutN[p3 + 1], rnz = A.restCutN[p3 + 2];
      const nxc = e[0] * rnx + e[4] * rny + e[8] * rnz, nyc = e[1] * rnx + e[5] * rny + e[9] * rnz, nzc = e[2] * rnx + e[6] * rny + e[10] * rnz;
      const dx = A.restCutO[p3] - c[0], dy = A.restCutO[p3 + 1] - c[1], dz = A.restCutO[p3 + 2] - c[2];
      const ox = c[0] + t[0] + e[0] * dx + e[4] * dy + e[8] * dz, oy = c[1] + t[1] + e[1] * dx + e[5] * dy + e[9] * dz, oz = c[2] + t[2] + e[2] * dx + e[6] * dy + e[10] * dz;
      for (let k = 0; k < NV; k++) {
        const i3 = 3 * (n * NV + k);
        cNorm[i3] = nxc; cNorm[i3 + 1] = nyc; cNorm[i3 + 2] = nzc;
        cOrig[i3] = ox; cOrig[i3 + 1] = oy; cOrig[i3 + 2] = oz;
      }
    });
    A.g.getAttribute('position').needsUpdate = true; A.eg.getAttribute('position').needsUpdate = true; A.g.getAttribute('normal').needsUpdate = true;
    A.g.getAttribute('cutNormal').needsUpdate = true; A.g.getAttribute('cutOrigin').needsUpdate = true;
    A.posed = true;
  }
  const REL_COL = [[0, WOOD], [2, new THREE.Color(0xe8cf7a)], [10, new THREE.Color(0xe59a24)], [60, new THREE.Color(0xeb4721)]];
  function relColor(mm, out) {
    if (mm <= REL_COL[0][0]) return out.copy(REL_COL[0][1]);
    for (let i = 1; i < REL_COL.length; i++) if (mm <= REL_COL[i][0]) { const [a0, c0] = REL_COL[i - 1], [a1, c1] = REL_COL[i]; return out.copy(c0).lerp(c1, (mm - a0) / (a1 - a0)); }
    return out.copy(REL_COL[REL_COL.length - 1][1]);
  }
  function quakeRel() {
    if (Q.rel.length) return Q.rel[Math.min(Q.rel.length - 1, Math.round(Q.playT * 25))];
    const r = quakeResult(state.rec, LEVELS[state.level].I);
    if (r && r.rel && current && current.parts && r.rel.length === current.parts.length) return r.rel;
    return null;
  }
  function drawChart() {
    const cv = qpChart, W = cv.width = Math.max(300, Math.round(cv.clientWidth * 2) || 600), H = cv.height = 96, ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    const rec = recOf(state.rec); if (!rec || !window.FHD) return;
    if (!rec._dec) { const dec = b64 => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Int16Array(u.buffer); }; rec._dec = Object.assign({}, rec, { ns: dec(rec.ns), ew: dec(rec.ew), ud: dec(rec.ud) }); }
    const g = FHD.groundFn(rec._dec, LEVELS[state.level].I, state.direction, true), dur = rec.dur;
    const nSamp = rec._dec.ns.length, fs = rec.fs;
    const xsMin = new Float32Array(W).fill(Infinity), xsMax = new Float32Array(W).fill(-Infinity);
    const ysMin = new Float32Array(W).fill(Infinity), ysMax = new Float32Array(W).fill(-Infinity);
    const zsMin = new Float32Array(W).fill(Infinity), zsMax = new Float32Array(W).fill(-Infinity);
    let mx = 0, mxH = 0, mxV = 0;
    for (let s = 0; s < nSamp; s++) {
      const t = s / fs; if (t > dur) break;
      const a = g(t);
      mxH = Math.max(mxH, Math.abs(a[0]), Math.abs(a[1])); mxV = Math.max(mxV, Math.abs(a[2])); mx = Math.max(mxH, mxV);
      const col = Math.min(W - 1, Math.floor((t / dur) * W));
      if (a[0] < xsMin[col]) xsMin[col] = a[0]; if (a[0] > xsMax[col]) xsMax[col] = a[0];
      if (a[1] < ysMin[col]) ysMin[col] = a[1]; if (a[1] > ysMax[col]) ysMax[col] = a[1];
      if (a[2] < zsMin[col]) zsMin[col] = a[2]; if (a[2] > zsMax[col]) zsMax[col] = a[2];
    }
    const sc = (H / 2 - 6) / (mx || 1);
    const band = (lo, hi, col) => {
      ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.beginPath();
      for (let i = 0; i < W; i++) {
        if (lo[i] > hi[i]) continue;
        const y0 = H / 2 - hi[i] * sc, y1 = H / 2 - lo[i] * sc;
        ctx.moveTo(i + 0.5, y0); ctx.lineTo(i + 0.5, Math.abs(y1 - y0) < 1 ? y0 + 1 : y1);
      }
      ctx.stroke();
    };
    band(ysMin, ysMax, 'rgba(23,23,23,0.28)'); band(zsMin, zsMax, 'rgba(79,134,232,0.7)'); band(xsMin, xsMax, 'rgba(235,71,33,0.85)');
    const done = Q.t.length ? Q.t[Q.t.length - 1] / dur : 0;
    if (Q.job && done < 1) { ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(done * W, 0, W - done * W, H); }
    if (Q.t.length || Q.done) { const x = Q.playT / dur * W; ctx.strokeStyle = '#171717'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    ctx.fillStyle = '#727272'; ctx.font = '20px Arimo, sans-serif';
    ctx.fillText(T(`最大 水平${Math.round(mxH * 100)}・Z ${Math.round(mxV * 100)} gal（X：赤、Y：灰、Z：青）`, `Peak ${Math.round(mxH * 100)} gal horizontal, Z ${Math.round(mxV * 100)} gal (X red, Y grey, Z blue)`), 8, 22);
  }
  let lastTick = 0, lastDrawn = -1, lastChartDraw = 0;
  function tickQuake(now) {
    const dtR = lastTick ? Math.min(0.1, (now - lastTick) / 1000) : 0; lastTick = now;
    if (!Q.cond || quakePlayer.hidden) return;
    const avail = Q.t.length ? Q.t[Q.t.length - 1] : 0;
    if (Q.playing && Q.t.length) {
      Q.playT = Math.min(Q.playT + dtR, avail);
      if (Q.done && Q.playT >= avail - 1e-6) { Q.playing = false; setPlayIcon(); drawChart(); }
    }
    const idx = Math.min(Q.t.length - 1, Math.max(0, Math.round(Q.playT * 25)));
    if (idx >= 0 && idx !== lastDrawn) { poseFrame(idx); lastDrawn = idx; paint(); }
    qpSlider.value = Q.dur ? Math.round(Q.playT / Q.dur * 1000) : 0;
    qpTime.textContent = `${Q.playT.toFixed(1)} / ${Q.dur.toFixed(1)} s`;
    if ((Q.playing || Q.job) && now - lastChartDraw >= 100) { lastChartDraw = now; drawChart(); quakeStatusText(); }
  }
  function quakeStatusText() {
    if (Q.err) { qpStatus.textContent = T('計算できませんでした：', 'The calculation failed: ') + Q.err; return; }
    if (Q.job) {
      const el = (performance.now() - Q.started) / 1000, p = Q.progress, eta = p > 0.02 ? el / p * (1 - p) : null;
      const dtStr = (Q.dt || 0.00006).toFixed(5);
      qpStatus.textContent = T(`計算中… ${Math.round(p * 100)}%` + (eta != null ? `（残り約${eta < 90 ? Math.ceil(eta) + '秒' : Math.ceil(eta / 60) + '分'}）` : '') + `。計算できたところまで再生しています。パネル${Q.n || current.parts.length}枚・接触点${Q.nc || '…'}か所を、${dtStr}秒刻みで計算しています。`,
        `Computing… ${Math.round(p * 100)}%` + (eta != null ? ` (about ${eta < 90 ? Math.ceil(eta) + ' s' : Math.ceil(eta / 60) + ' min'} left)` : '') + `. Playback follows the calculation as it goes. ${Q.n || current.parts.length} panels and ${Q.nc || '…'} contact points, stepped every ${dtStr} s.`);
      return;
    }
    const r = Q.result; if (!r) { qpStatus.textContent = ''; return; }
    qpStatus.textContent = r.tCollapse >= 0
      ? T(`${r.tCollapse.toFixed(1)}秒の時点で、ほぞが半分以上外れたパネルが出ました（＝倒壊の始まり）。そのあとも揺れの終わりまで動きを計算して表示しています（落ちたパネルは床や地面で止まります）。ただし崩れたあとの動きは目安で、判定はほぞが外れ始めた1秒後までの値で行っています。`,
        `At ${r.tCollapse.toFixed(1)} s a panel came more than halfway out of its finger joint – the start of collapse. The motion is still computed to the end of the shaking (loose panels land on floors or the ground), but the motion after collapse is only indicative; the damage grade uses the values up to one second after that moment.`)
      : '';
  }

  // ------------------------------------------------------------------ UI update
  function updateSliderFill(el, color) {
    const min = parseFloat(el.min), max = parseFloat(el.max), val = parseFloat(el.value), pct = ((val - min) / (max - min)) * 100;
    const track = `linear-gradient(to right, ${color} 0%, ${color} ${pct}%, #eeeeee ${pct}%, #eeeeee 100%)`;
    el.style.background = track; if (DESIGN) el.style.setProperty('--track', track);
  }
  const fmtMM = x => x == null || isNaN(x) ? '—' : x < 1 ? `${x.toFixed(1)}<span>mm</span>` : x < 1000 ? `${Math.round(x)}<span>mm</span>` : `${(x / 1000).toFixed(2)}<span>m</span>`;
  const hangCache = new Map();
  function hangCount() {
    if (!current || !current.parts) return null;
    const parts = current.parts, m = metric, rho = panelDensity(), pk = panelKey();
    const key = partsSig(parts) + '|' + pk;
    if (hangCache.has(key)) return hangCache.get(key);
    hangCache.set(key, null);
    setTimeout(() => {
      try {
        const cm = FH.contactModel(parts, m), up = new Map(), reach = new Set();
        for (const [a, b, ax] of cm.pts) { if (ax !== 2) continue; if (a < 0) reach.add(b); else { if (!up.has(a)) up.set(a, new Set()); up.get(a).add(b); } }
        const st = [...reach]; while (st.length) { const a = st.pop(); for (const b of (up.get(a) || [])) if (!reach.has(b)) { reach.add(b); st.push(b); } }
        const list = parts.map((_, i) => i).filter(i => !reach.has(i));
        let vol = 0; parts.forEach((p, pi) => { for (const [lo, hi] of FH.partBoxes(parts, pi, m)) { let v = 1; for (let k = 0; k < 3; k++) v *= (hi[k] - lo[k]) / 1000; vol += v; } });
        hangCache.set(key, { list, mass: vol * rho });
        if (current && current.parts === parts && panelKey() === pk) updateUI();
      } catch (e) { /* leave blank */ }
    }, 30);
    return null;
  }
  // effective density of the sandwich panel (OSB skins + EPS core) for the current panel thickness
  function panelDensity() {
    const m = window.FHD ? FHD.MAT : { tO: 0.012, rhoO: 640, rhoE: 20 }, t = state.panel.t / 1000, tOSB = Math.min(t, 2 * m.tO);
    return (tOSB * m.rhoO + Math.max(0, t - tOSB) * m.rhoE) / t;
  }
  function renderChips() {
    if (!recChips.children.length) {
      RECS.forEach(r => { const b = document.createElement('button'); b.className = 'tool-pill'; b.dataset.rec = r.key; b.textContent = shortRec(r); b.addEventListener('click', () => { state.rec = r.key; stopQuake(); updateUI(); }); recChips.appendChild(b); });
      LEVELS.forEach((L, i) => { const b = document.createElement('button'); b.className = 'tool-pill'; b.dataset.level = i; b.textContent = L.label; b.addEventListener('click', () => { state.level = i; stopQuake(); updateUI(); }); shindoChips.appendChild(b); });
    }
    recChips.querySelectorAll('[data-rec]').forEach(b => { const r = recOf(b.dataset.rec); b.textContent = shortRec(r); b.title = T(`${r.name}・${r.site}（記録の計測震度 ${r.I.toFixed(2)}）`, `${recName(r)} – ${recSite(r)} (instrumental intensity ${r.I.toFixed(2)})`); b.classList.toggle('active', b.dataset.rec === state.rec); });
    shindoChips.querySelectorAll('[data-level]').forEach(b => { b.textContent = LEVELS[+b.dataset.level].label; b.classList.toggle('active', +b.dataset.level === state.level); });
    const rec = recOf(state.rec), L = LEVELS[state.level];
    if (rec && state.levelOff) shindoInfo.textContent = T('震度を選ぶと、その結果を色で表示します', 'Pick an intensity to colour its result');
    else if (rec) shindoInfo.textContent = T(`いま選んでいる${shindoName(L)}：標準の揺れを ${Math.pow(10, (L.I - rec.I) / 2).toFixed(2)} 倍（最大 水平${Math.round(rec.pgaH * Math.pow(10, (L.I - rec.I) / 2))}・Z ${Math.round((rec.pgaV || 0) * Math.pow(10, (L.I - rec.I) / 2))} gal）`, `Selected ${shindoName(L)}: standard motion × ${Math.pow(10, (L.I - rec.I) / 2).toFixed(2)} (peak ${Math.round(rec.pgaH * Math.pow(10, (L.I - rec.I) / 2))} gal horizontal, Z ${Math.round((rec.pgaV || 0) * Math.pow(10, (L.I - rec.I) / 2))} gal)`);
  }
  function renderGradeTable() {
    gradeTable.innerHTML = '';
    const add = (cls, txt, title) => { const d = document.createElement(cls === 'gc' ? 'button' : 'div'); d.className = cls; d.textContent = txt; if (title) d.title = title; gradeTable.appendChild(d); return d; };
    add('gh', ''); LEVELS.forEach(L => add('gh', L.label));
    RECS.forEach(r => {
      add('gr', shortRec(r), r.name);
      LEVELS.forEach((L, i) => {
        const res = quakeResult(r.key, L.I), c = add('gc', res ? ['○', '△', '▲', '×'][res.grade] : '·', res ? GRADES[res.grade].label + T(`（ずれ最大 ${res.joint.toFixed(1)}mm）`, ` (max slip ${res.joint.toFixed(1)} mm)`) : T('未計算：押すと選んで「シミュレーション再生」で計算できます', 'Not computed yet: click to select it, then press “Play simulation”'));
        c.className = 'gc ' + (res ? 'g' + res.grade : 'na') + (res && res.fine ? ' fine' : '') + (r.key === state.rec && i === state.level && !state.levelOff ? ' sel' : '');
        if (res) c.title += res.fine ? T('・本解析', ' · detailed analysis') : T('・仮解析', ' · preliminary analysis');
        c.addEventListener('click', () => {
          // the chosen intensity again: back to the plain laid-out form (no result colours); another one: choose it
          if (r.key === state.rec && i === state.level && !state.levelOff) state.levelOff = true;
          else { state.rec = r.key; state.level = i; state.levelOff = false; }
          stopQuake(); updateUI();
        });
      });
    });
  }
  function updateBuildStepUI() {
    const n = current && current.parts ? current.parts.length : 0;
    buildOrderSlider.max = Math.max(0, n);
    if (state.buildStep > n) state.buildStep = n;
    buildOrderSlider.value = state.buildStep; buildCountText.textContent = `${state.buildStep} / ${n}`;
    updateSliderFill(buildOrderSlider, '#171717');
    paint();
  }
  // ---- design edition: panel layout breakdown and the assembly steps (right panel)
  function updateUI() {
    updatePhoneUI(); renderCuts();
    const p = provider(); if (staticBox.open && p && p.ensure && current && current.parts) p.ensure();
    const hasParts = !!(current && current.parts && current.parts.length);
    renderChips(); renderGradeTable();
    const L = LEVELS[state.level], rec = recOf(state.rec);
    const qres = hasParts ? quakeResult(state.rec, L.I) : null, res = hasParts ? (qres && qres.fine ? qres : Q.cond === condKey(state.rec, L.I) && Q.result ? Q.result : qres) : null;
    // badge = result for the chosen record and intensity
    if (!hasParts) { verdictBadge.textContent = '—'; verdictBadge.style.background = '#999999'; }
    else if (Q.job) { verdictBadge.textContent = T('計算中', 'Computing'); verdictBadge.style.background = '#999999'; }
    else if (!res) { verdictBadge.textContent = T('未計算', 'Not run'); verdictBadge.style.background = '#999999'; }
    else { verdictBadge.textContent = GRADES[res.grade].label; verdictBadge.style.background = GRADES[res.grade].color; }
    verdictBadge.className = 'verdict-badge';
    // gauge = largest intensity without collapse for this record
    const ms = hasParts ? maxSafeLevel(state.rec) : null, arcLen = 226.2;
    const ratio = !ms ? 0 : ms.idx < 0 ? 0.04 : (ms.idx + 1) / 5, col = !ms ? '#cccccc' : ms.idx < 0 ? '#eb4721' : ms.idx >= 3 ? '#73c575' : ms.idx >= 1 ? '#e59a24' : '#eb4721';
    gaugeArc.style.strokeDashoffset = (arcLen * (1 - ratio)).toFixed(1); gaugeArc.setAttribute('stroke', col); gaugeDot.setAttribute('fill', col);
    const ang = Math.PI * (1 - ratio); gaugeDot.setAttribute('cx', (90 + 72 * Math.cos(ang)).toFixed(1)); gaugeDot.setAttribute('cy', (90 - 72 * Math.sin(ang)).toFixed(1));
    lambdaVal.textContent = ms ? (ms.idx >= 0 ? T('震度', '') + ms.text : ms.text) : '—';
    lambdaVal.style.fontSize = !ms ? '26px' : lambdaVal.textContent.length > 5 ? '17px' : '22px';
    gaugeSub.textContent = T('倒れずに耐える最大の震度', 'Highest JMA intensity survived');
    // text
    const cond = T(`${state.fixed ? '基礎に固定' : `地面に置いただけ（摩擦${state.ground.toFixed(1)}）`}・パネルどうしの摩擦${state.friction.toFixed(2)}・揺れの向き${state.direction}°・すき間${state.clear}mm・ビス${state.screws ? '1本' : 'なし'}`,
      `${state.fixed ? 'anchored' : `resting on the ground (friction ${state.ground.toFixed(1)})`}, panel friction ${state.friction.toFixed(2)}, direction ${state.direction}°, play ${state.clear} mm, ${state.screws ? '1 screw/joint' : 'no screws'}`);
    if (!hasParts) verdictText.textContent = state.mode === 'create' ? T('ブロックで形をつくり、「パネルを割り付ける」を押すと揺らせます。', 'Stack blocks, then press “Lay out panels” to be able to shake the form.') : '—';
    else if (Q.job) verdictText.textContent = T(`震度${L.label}の揺れで、パネル1枚ずつの動きを計算しています（${cond}）。`, `Computing how each panel moves in shaking of JMA intensity ${L.label} (${cond}).`);
    else if (res) {
      const st = settleInfo();
      const g = res.grade, early = res.tCollapse >= 0 && res.tCollapse < 0.3;
      const txt = T(['揺れのあいだ、パネルどうしのずれは2mm未満で、ほぼ動きません。',
        'パネルがわずかにずれたり浮いたりしますが、揺れが収まるとほぼ元に戻ります。',
        'パネルどうしがはっきりずれたり浮き上がったりします。倒れはしませんが、ずれが残る所があります。',
        early ? '揺れが強くなる前から、摩擦だけで支えるパネルが自分の重さでずれ落ち、ほぞが半分以上外れます。' : 'ほぞが半分以上外れるパネルが出ます。そこから崩れ始めるおそれがあります。'][g],
        ['Panels slip less than 2 mm against each other; the form barely moves.',
        'Panels slip or lift slightly but settle back almost to where they were once the shaking stops.',
        'Panels clearly slip or lift. The form stays up, but some joints are left out of place.',
        early ? 'Even before the strong shaking arrives, panels held only by friction slide down under their own weight and come more than halfway out of their joints.' : 'Some panels come more than halfway out of their finger joints – the form may start to collapse from there.'][g]);
      const sl = res.slide >= 1000 ? (res.slide / 1000).toFixed(2) + ' m' : Math.round(res.slide) + ' mm', stv = res.settle != null ? res.settle : st ? st.settle : 0;
      verdictText.textContent = T(`震度${L.label}：`, `JMA ${L.label}: `) + txt
        + (res.slide > 20 ? T(` 形全体は地面の上を最大${sl.replace(' ', '')}滑ります。`, ` The whole form slides up to ${sl} across the ground.`) : '')
        + (res.screws > 0 ? T(` 留めているビス${res.screwsTotal ? res.screwsTotal + '本のうち' : ''}${res.screws}本が抜けるか、効かなくなります。`, ` ${res.screws}${res.screwsTotal ? ' of the ' + res.screwsTotal : ''} screws pull out or give way.`) : '')
        + (res.crush > 1 ? T(` パネルの面の断熱材（EPS）が最大${res.crush.toFixed(0)}mmつぶれます。`, ` The EPS core under a panel face is crushed by up to ${res.crush.toFixed(0)} mm.`) : '')
        + (stv > 2 ? T(` ※地震の前から、摩擦だけで支えるパネルが自分の重さで最大${Math.round(stv)}mmずれています（ずれの値は地震によって増えた分です）。`, ` Note: before the earthquake, panels held only by friction have already settled by up to ${Math.round(stv)} mm under their own weight (the slip values above are what the shaking adds).`) : '')
        + T(`（${cond}）`, ` (${cond})`);
    } else if (settleInfo() && settleInfo().grade === 3) verdictText.textContent = T(`地震の前に、自分の重さだけで、摩擦だけで支えるパネルがずれ落ち、${settleInfo().settle > 1000 ? 'そのまま下まで落ちます' : 'ほぞが外れ始めます（計算上のずれ ' + Math.round(settleInfo().settle) + 'mm）'}。ビスで留めていないため、すき間があると両脇の摩擦だけでは留まれません。ほぞのすき間やビスの有無で結果が大きく変わるため、「？」の説明もご覧ください。「シミュレーション再生」で動きを確かめられます。`,
      `Even without an earthquake, panels held only by friction slide down under their own weight and ${settleInfo().settle > 1000 ? 'fall through' : 'start to leave their joints (computed slip ' + Math.round(settleInfo().settle) + ' mm)'}. With no screws, friction at the sides cannot hold them once the joints have play. The result depends strongly on the play and on whether screws are used – see the “?” notes. Press “Play simulation” to watch it.`);
    else verdictText.textContent = T(`この条件（${cond}）では、まだ計算していません。「シミュレーション再生」を押すと、パネル1枚ずつの動きを計算して再生します。`, `Not computed yet for these conditions (${cond}). Press “Play simulation” to compute how every panel moves and play it back.`);
    if (hasParts && current && current.layoutNote) verdictText.textContent = current.layoutNote + ' ' + verdictText.textContent;
    // cards
    const show = res || null;
    qJoint.innerHTML = show ? fmtMM(show.joint) : '—'; qRes.innerHTML = show ? fmtMM(show.res) : '—';
    qSlide.innerHTML = show ? fmtMM(show.slide) : '—'; qUplift.innerHTML = show ? fmtMM(show.uplift) : '—';
    const crushTxt = show && show.crush > 0.05 ? T(`・つぶれ${show.crush.toFixed(1)}mm`, ` · crushed ${show.crush.toFixed(1)} mm`) : '';
    qPress.innerHTML = show ? `${show.press.toFixed(2)}<span>${T('N/mm²（目安0.10）', 'N/mm² (limit 0.10)')}${crushTxt}</span>` : '—';
    qPress.style.color = show && show.crush > 0.05 ? '#eb4721' : show && show.press > 0.085 ? '#e59a24' : '';
    const stl = show && show.settle != null ? show.settle : (settleInfo() ? settleInfo().settle : null);
    qSettle.innerHTML = stl != null ? fmtMM(stl) : '—'; qSettle.style.color = stl > 10 ? '#eb4721' : stl > 2 ? '#e59a24' : '';
    { const pp = metric.panel; panelVal.innerHTML = `${fmtD(pp[0])}×${fmtD(pp[1])}<span>×${fmtD(pp[2])}mm</span>`; panelVal.style.fontSize = '15px'; }
    [qJoint, qRes, qSlide, qUplift, qPress, qSettle].forEach(e => { e.style.fontSize = '17px'; });
    const hc = hasParts ? hangCount() : null;
    hangVal.innerHTML = hc ? `${hc.list.length}<span>${T('枚', 'panels')}</span>` : '—'; hangVal.style.color = hc && hc.list.length ? '#e59a24' : '';
    massVal.innerHTML = hc ? `${(hc.mass / 1000).toFixed(1)}<span>t</span>` : '—';
    // shake button
    if (Q.job) { shakeBtnText.textContent = T('計算をやめる', 'Stop calculation'); shakeBtn.classList.add('shaking'); }
    else { shakeBtn.classList.remove('shaking'); shakeBtnText.textContent = Q.cond === condKey(state.rec, L.I) && Q.t.length ? T('もう一度再生', 'Play again') : (fineReplay.has(condKey(state.rec, L.I)) || replayCache.has(condKey(state.rec, L.I))) ? T('シミュレーション再生', 'Play simulation') : T('シミュレーション再生', 'Play simulation'); }
    shakeBtn.disabled = !hasParts;
    if (!batch) { const allKnown = hasParts && LEVELS.every(L2 => quakeResult(state.rec, L2.I)); batchBtn.disabled = !hasParts || allKnown; batchBtn.textContent = allKnown ? T('全部の震度を計算済み', 'All intensities computed') : batchLabel(); }
    // static reference
    const fmtL = x => x == null || isNaN(x) ? '—' : x >= 1.995 ? '2.0+' : x.toFixed(2);
    const computing = !!(p && p.busy && p.busy());
    const lFree = hasParts && p ? p.lambda(state.friction, gkFor(false, state.ground), state.direction) : null;
    const lFix = hasParts ? fixedLambda() : null;
    const notYet = !hasParts ? '—' : ana && ana.fine ? T('解析中', 'Analysing') : (PHONE ? T('パソコン版で計算', 'On a computer') : T('本解析で計算', 'Detailed analysis'));
    freeVal.textContent = lFree == null ? notYet : fmtL(lFree);
    fixedVal.textContent = lFix == null ? notYet : fmtL(lFix);
    const lam = currentLambda(), hasLam = lam != null && !isNaN(lam), cl = hasLam ? classify(currentMech(), lam) : null;
    if (staticBox.open && engineErr && lFree == null) {
      modeVal.textContent = T('計算不可', 'Unavailable'); modeVal.title = engineErr; freeVal.title = engineErr; fixedVal.title = engineErr;
    } else {
      modeVal.textContent = cl ? cl.label : '—'; modeVal.title = ''; freeVal.title = ''; fixedVal.title = '';
    }
    const kobe = recOf('std');
    if (hasLam && kobe) { const I = lam <= 0 ? 0 : kobe.I + 2 * Math.log10(lam * 980.665 / kobe.pgaH); staticShindo.textContent = I < 4.5 ? T('震度4以下', '4 or below') : shindoName(LEVELS[I < 5 ? 0 : I < 5.5 ? 1 : I < 6 ? 2 : I < 6.5 ? 3 : 4]); }
    else staticShindo.textContent = '—';
    [freeVal, fixedVal, modeVal, staticShindo].forEach(e => { e.style.fontSize = '15px'; });
    groundVal.textContent = state.fixed ? T('基礎に固定中', 'anchored') : state.ground.toFixed(1);
    groundSlider.disabled = state.fixed; groundGroup.style.opacity = state.fixed ? 0.5 : 1;
    updateSliderFill(groundSlider, '#171717');
    clearVal.textContent = `${state.clear} mm`;
    document.querySelectorAll('#clearChips [data-clear]').forEach(b => b.classList.toggle('active', Math.abs(parseFloat(b.dataset.clear) - state.clear) < 1e-6));
    screwVal.textContent = state.screws ? T('各接合1本', '1 per joint') : T('なし', 'None');
    document.querySelectorAll('#screwChips [data-screw]').forEach(b => b.classList.toggle('active', +b.dataset.screw === state.screws));

    const n = hasParts ? current.parts.length : 0;
    partCountVal.innerHTML = `${n}<span>${T('枚', '')}</span>`;
    if (hasParts) {
      const d = current.dimsMM;
      dimVal.innerHTML = `${fmtM(d[0])}×${fmtM(d[1])}×${fmtM(d[2])}<span>m</span>`;
      asmVal.textContent = current.complete ? T('できる', 'Yes') : current.core ? T(`${current.core}枚は一体で`, `${current.core} as one unit`) : T(`${current.removable}/${n}枚まで`, `${current.removable} of ${n}`);
    } else { dimVal.innerHTML = '—'; asmVal.textContent = '—'; }
    asmVal.style.fontSize = '15px'; dimVal.style.fontSize = '15px';
    if (!stageNameInput.hidden) { /* editing name */ } else stageFormName.textContent = current ? current.title : '';
    const pp = metric.panel;
    const nOut = !hasParts ? 0 : state.mode === 'create' ? (custom.tiled ? custom.removed.length : 0) : (() => { const f = current.sel && Store.get(current.sel.owner, current.sel.id); return f && f.data.removedParts ? f.data.removedParts.length : 0; })();
    const nFl = hasParts ? storeysOf(current.parts) : 1, flJ = nFl > 1 ? ` · ${nFl}階建` : '', flE = nFl > 1 ? ` · ${nFl} storeys` : '';
    stageFormDim.textContent = hasParts ? T(`${n}枚 · ${nOut ? (current.nBodies > 1 ? current.nBodies + '個の塊' : '1つの殻') + `（${nOut}枚外した状態）` : current.nBodies > 1 ? current.nBodies + '個の塊' : nFl > 1 ? '' : '1つの閉じた殻'}${nFl > 1 && (nOut || current.nBodies > 1) ? flJ : nFl > 1 ? flJ.slice(3) : ''} · パネル${fmtD(pp[0])}×${fmtD(pp[1])}×${fmtD(pp[2])}`, `${n} panels · ${nOut ? (current.nBodies > 1 ? current.nBodies + ' shells' : 'one shell') + ` (${nOut} taken out)` : current.nBodies > 1 ? current.nBodies + ' shells' : nFl > 1 ? '' : 'one closed shell'}${nFl > 1 && (nOut || current.nBodies > 1) ? flE : nFl > 1 ? flE.slice(3) : ''} · panel ${fmtD(pp[0])}×${fmtD(pp[1])}×${fmtD(pp[2])}`) : T(`パネル${fmtD(pp[0])}×${fmtD(pp[1])}×${fmtD(pp[2])}mm`, `Panel ${fmtD(pp[0])}×${fmtD(pp[1])}×${fmtD(pp[2])} mm`);
    formHelpBtn.hidden = !(state.mode === 'gallery' && current && presetKey(current.sel));

    buildOrderSlider.max = Math.max(0, n);
    if (state.buildStep > n) state.buildStep = n;
    buildOrderSlider.value = state.buildStep; buildCountText.textContent = `${state.buildStep} / ${n}`;
    updateSliderFill(buildOrderSlider, '#171717');
    dirVal.textContent = `${state.direction}°` + T('（水平の揺れ2方向（X・Y）をこの角度だけ回す。Z方向の揺れはそのまま）', ' (the two horizontal components X and Y are turned by this angle; Z stays)'); updateSliderFill(dirSlider, '#171717');
    frictionVal.textContent = state.friction.toFixed(2); updateSliderFill(frictionSlider, '#171717');
    renderActions(); renderAna();
    paint();
  }

  // ------------------------------------------------------------------ saved forms store (db, or this browser)
  const Store = (() => {
    let db = null, user = null, myId = null, mode = 'local';
    const forms = new Map();          // key "uid/id" -> {id, owner, data}
    const subs = new Map(); let rootUnsub = null; const names = {};
    const listeners = [];
    const LS = 'fithouse.forms.v1';
    const emit = () => listeners.forEach(f => f());
    function loadLocal() {
      forms.clear();
      try { (JSON.parse(localStorage.getItem(LS) || '[]')).forEach(f => forms.set('me/' + f.id, { id: f.id, owner: 'me', data: f })); } catch (e) { /* storage unavailable */ }
      emit();
    }
    function saveLocal() {
      try { localStorage.setItem(LS, JSON.stringify([...forms.values()].filter(f => f.owner === 'me').map(f => Object.assign({ id: f.id }, f.data)))); return true; } catch (e) { return false; }
    }
    function watchUser(uid) {
      if (subs.has(uid) || subs.size > 50) return;
      subs.set(uid, db.collection('forms/' + uid + '/items').onSnapshot(snap => {
        for (const k of [...forms.keys()]) if (k.startsWith(uid + '/')) forms.delete(k);
        snap.docs.forEach(d => forms.set(uid + '/' + d.id, { id: d.id, owner: uid, data: d.data() }));
        resolveNames(); emit();
      }, () => {}));
    }
    async function resolveNames() {
      if (!user || !user.profiles) return;
      const ids = [...new Set([...forms.values()].map(f => f.owner))].filter(id => id !== 'me' && !(id in names));
      if (!ids.length) return;
      try { const ps = await user.profiles(ids); ids.forEach(id => { names[id] = (ps && ps[id] && ps[id].name) || ''; }); emit(); } catch (e) { /* names stay blank */ }
    }
    // the original FitHouse forms are written once into the gallery as ordinary entries (anyone may then edit or delete them)
    function seedData(f, i) {
      const now = Date.now();
      return { name: `${f.code} ${f.name}`, parts: f.parts, panel: [760, 120], preset: f.key, authorName: 'FitHouse', createdAt: now - i, updatedAt: now - 1000 - i };
    }
    async function seed() {
      // browser-only (offline) copy; the shared gallery is filled once from outside the page
      D.forms.forEach((f, i) => forms.set('me/' + f.key, { id: f.key, owner: 'me', data: seedData(f, i) }));
      saveLocal(); try { localStorage.setItem('fithouse.seeded.v1', '1'); } catch (e) { /* ignore */ }
      emit();
    }
    async function init() {
      loadLocal();
      try {
        if (!(window.claude && window.claude.use)) return;
        const [d, u] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
        if (!d || !u) return;
        const id = await u.id(); if (!id) return;
        db = d; user = u; myId = id; mode = 'db'; forms.clear();
        rootUnsub = db.collection('forms').onSnapshot(snap => { snap.docs.forEach(doc => watchUser(doc.id)); }, () => {});
        watchUser(myId); emit();
      } catch (e) { /* keep local */ }
      finally {
        if (mode !== 'db') { let done = false; try { done = localStorage.getItem('fithouse.seeded.v1') === '1'; } catch (e) { done = true; } if (!done) seed(); }
        if (mode !== 'db') {           // the gallery now keeps only a few basic forms: drop browser copies of the retired ones
          const gone = [...forms.entries()].filter(([, f]) => f.owner === 'me' && f.data && f.data.preset && !D.forms.some(b => b.key === f.data.preset));
          if (gone.length) { gone.forEach(([k]) => forms.delete(k)); saveLocal(); emit(); }
        }
      }
    }
    return {
      init, onChange: f => listeners.push(f),
      mode: () => mode,
      list: () => [...forms.values()].sort((a, b) => (b.data.updatedAt || 0) - (a.data.updatedAt || 0)),
      get: (owner, id) => forms.get(owner + '/' + id),
      isMine: f => f && (f.owner === 'me' || f.owner === myId),
      author: f => (f.data && f.data.authorName) || (Store.isMine(f) ? T('あなた', 'You') : (names[f.owner] || T('共有メンバー', 'Team member'))),
      async save(id, data, owner) {
        const now = Date.now(); data = Object.assign({}, data, { updatedAt: now }); if (!data.createdAt) data.createdAt = now;
        if (!id) id = 'f' + now.toString(36) + Math.random().toString(36).slice(2, 7);
        if (mode === 'db') {
          const o = owner && owner !== 'me' ? owner : myId;      // anyone may save over anyone's form
          await db.doc('forms/' + o).set({ updatedAt: now });
          await db.doc('forms/' + o + '/items/' + id).set(data);
          forms.set(o + '/' + id, { id, owner: o, data }); emit();
          return { owner: o, id };
        }
        forms.set('me/' + id, { id, owner: 'me', data });
        if (!saveLocal()) throw new Error(T('このブラウザでは保存できませんでした（プライベートモードなど）。', 'This browser would not let the page save (private mode, for example).'));
        emit(); return { owner: 'me', id };
      },
      async remove(f) {
        if (mode === 'db') await db.doc('forms/' + f.owner + '/items/' + f.id).delete();
        forms.delete(f.owner + '/' + f.id); if (mode !== 'db') saveLocal(); emit();
      },
    };
  })();

  // ------------------------------------------------------------------ selecting / showing forms
  function builtin(key) { return D.forms.find(f => f.key === key); }
  // a gallery entry that is still one of the original FitHouse forms, unchanged: its precomputed results can be used
  function presetKey(sel) {
    if (!sel) return null;
    const f = Store.get(sel.owner, sel.id); const k = f && f.data && f.data.preset; if (!k) return null;
    const b = builtin(k); return b && f.data.parts && partsSig(f.data.parts) === partsSig(b.parts) ? k : null;   // precomputed data belong to that exact layout
  }
  function formTitle(f) {
    const k = f.data.preset, b = k && builtin(k);
    if (b && f.data.name === `${b.code} ${b.name}`) return `${b.code} ${formName(b)}`;
    return f.data.name || T('名前のない形', 'Untitled form');
  }
  function firstForm() { const l = Store.list(); return l.length ? { kind: 'saved', id: l[0].id, owner: l[0].owner } : null; }
  function showEmpty() {
    state.sel = null; stopShake(); stopBuildPlay(); hideRename(); stopBatch(); resetConfirmDelete();
    current = { title: T('ギャラリーに形がありません', 'The gallery is empty'), sel: null, parts: null };
    clearAssembly(); markActive(); updateUI();
  }
  // ---- every form uses the structurally best layout (walls upright, roofs resting on walls at both ends).
  // Forms saved before that rule (flag layoutOpt missing) are brought up to date the first time they are shown:
  // the built-in forms take their published optimal layout, any other form is re-optimised shell by shell.
  const LAYOUT_V = 1, optimizing = new Set();
  async function optimizeParts(parts) {
    const bodies = FH.partsToBodies(parts), out = []; let changed = false;
    for (const [bi, b] of bodies.entries()) {
      const before = FH.layoutKinds(b.cubes, b.parts);
      let r = await tilePool.call({ type: 'tile', cubes: b.cubes, timeLimit: 40, optimize: true });
      if (!r.ok && r.reason === 'infeasible') r = await tilePool.call({ type: 'tile', cubes: b.cubes, timeLimit: 60, relax: true, optimize: true });
      const after = r.ok ? FH.layoutKinds(b.cubes, r.parts) : null;
      const use = after && (!before || after.cost < before.cost) ? r.parts : b.parts;
      if (use !== b.parts) changed = true;
      use.forEach(p => out.push([...p.slice(0, 6), p[6] + b.off[0], p[7] + b.off[1], p[8] + b.off[2], bi, b.off[0], b.off[1], b.off[2]]));
    }
    if (!changed) return null;
    const all = FH.realOverlap(out, metric), own = bodies.reduce((s, b, bi) => s + FH.realOverlap(out.filter(p => p[9] === bi), metric), 0);
    return all - own > 1 ? null : out;      // never let shells run into each other
  }
  async function ensureOptimalLayout(sel) {
    const f = Store.get(sel.owner, sel.id), tag = sel.owner + '/' + sel.id;
    if (!f || !f.data || !f.data.parts || (f.data.layoutOpt || 0) >= LAYOUT_V || optimizing.has(tag)) return;
    if (f.data.removedParts && f.data.removedParts.length) return;      // panels taken out on purpose: keep that layout as it is
    if (f.data.floors > 1 || f.data.parts.some(p => p[13] === 1)) return;   // storeys: laid out storey by storey when built, keep it
    optimizing.add(tag);
    try {
      const b = f.data.preset && builtin(f.data.preset);
      const parts = b ? (partsSig(b.parts) !== partsSig(f.data.parts) ? b.parts : null) : await optimizeParts(f.data.parts);
      const data = Object.assign({}, f.data, parts ? { parts } : {}, { layoutOpt: LAYOUT_V });
      if (parts) delete data.bodies;                                // block records rebuilt from the new panels when edited
      try { await Store.save(f.id, data, f.owner); } catch (e) { f.data = data; }   // view-only: use it for this session
      if (parts && state.mode === 'gallery' && state.sel && state.sel.id === sel.id && state.sel.owner === sel.owner) {
        await selectForm(sel);
        if (current) { current.layoutNote = T('この形の割り付けを、構造的に最も強い並べ方（壁は縦向き、天井・屋根は両端を壁で支える向き）に更新しました。', 'This form now uses the strongest panel layout (walls upright, roofs resting on walls at both ends).'); updateUI(); }
      }
    } catch (e) { /* keep the stored layout */ } finally { optimizing.delete(tag); }
  }

  async function selectForm(sel) {
    if (!sel || !Store.get(sel.owner, sel.id)) { const f = firstForm(); if (!f) { showEmpty(); return; } sel = f; }
    state.sel = sel; stopShake(); stopBuildPlay(); hideRename(); stopBatch(); resetConfirmDelete(); engineErr = null;
    const form = Store.get(sel.owner, sel.id);
    const parts = form.data.parts, title = formTitle(form);
    current = { title, sel, parts: null };
    showParts(parts, {});
    const live = null, sa = form.data.analysis && form.data.analysis[panelKey()];
    if (sa && sa.T && sa.sig === partsSig(parts)) anaTables.set(anaKeyOf(parts), sa.T);       // analysed earlier on this computer and saved with the form
    current.provider = makeProvider(live, () => anaTable(parts));
    const key = panelKey(), pk = presetKey(sel);
    if (pk && D.precomputed.includes(key)) {
      current.provider = pendingProvider;
      const cur = current;
      loadAnalysis(key).then(T => {
        if (current !== cur || panelKey() !== key) return;
        current.provider = makeProvider(live, T && T[pk] ? T[pk] : () => anaTable(parts)); updateUI();
      });
    }
    if (pk && !(window.FH_DYN && window.FH_DYN[key])) loadDyn(key).then(t => { if (t && current && current.sel === sel) updateUI(); });
    markActive(); updateUI();
    ensureOptimalLayout(sel);
  }

  function markActive() {
    galleryList.querySelectorAll('.gallery-item').forEach(b => {
      const s = state.sel; b.classList.toggle('active', !!s && b.dataset.kind === s.kind && b.dataset.id === s.id && (b.dataset.owner || '') === (s.owner || ''));
    });
  }

  // thumbnails
  const thumbCache = new Map();
  let thumbR = null, thumbScene = null, thumbCam = null, thumbMeshMat = null, thumbEdgeMat = null; const thumbQueue = [];
  function thumbFor(key, parts, img) {
    if (thumbCache.has(key)) { img.src = thumbCache.get(key); return; }
    thumbQueue.push({ key, parts, img }); if (thumbQueue.length === 1) setTimeout(drainThumbs, 30);
  }
  function drainThumbs() {
    if (!thumbQueue.length) return;
    if (!thumbR) {
      const cv = document.createElement('canvas'); cv.width = 168; cv.height = 168;
      thumbR = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
      thumbScene = new THREE.Scene(); thumbScene.add(new THREE.HemisphereLight(0xfff9f2, 0xd9d2cc, 0.95));
      const dl = new THREE.DirectionalLight(0xfff5e8, 0.8); dl.position.set(5, 9, 6); thumbScene.add(dl);
      thumbCam = new THREE.PerspectiveCamera(30, 1, 0.1, 500);
      thumbMeshMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
      thumbEdgeMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5 });
    }
    const { key, parts, img } = thumbQueue.shift();
    if (!thumbCache.has(key)) {
      const ext = cellsExtent(parts);
      const map = makeMap([(ext.loMM[0] + ext.hiMM[0]) / 2, (ext.loMM[1] + ext.hiMM[1]) / 2, ext.loMM[2]]);
      const b = buildAssemblyMeshes(parts, parts.map((_, k) => k), map);
      const c = b.g.getAttribute('color').array; for (let k = 0; k < c.length; k += 3) { c[k] = WOOD.r; c[k + 1] = WOOD.g; c[k + 2] = WOOD.b; }
      const ec = b.eg.getAttribute('color').array; for (let k = 0; k < ec.length; k += 3) { ec[k] = EDGE.r; ec[k + 1] = EDGE.g; ec[k + 2] = EDGE.b; }
      const m = new THREE.Mesh(b.g, thumbMeshMat);
      const e = new THREE.LineSegments(b.eg, thumbEdgeMat);
      thumbScene.add(m); thumbScene.add(e);
      const L = Math.max(...ext.size) / 1000, H = ext.size[2] / 1000;
      thumbCam.position.set(L * 1.45, H * 0.5 + L * 1.05, L * 1.75); thumbCam.lookAt(0, H * 0.42, 0);
      thumbR.render(thumbScene, thumbCam); thumbCache.set(key, thumbR.domElement.toDataURL('image/png'));
      thumbScene.remove(m); thumbScene.remove(e); b.g.dispose(); b.eg.dispose();
    }
    if (img.isConnected) img.src = thumbCache.get(key);
    if (thumbQueue.length) setTimeout(drainThumbs, 30);
  }

  function galleryItem(kind, id, owner, code, name, spec, parts, thumbKey, title) {
    const btn = document.createElement('button');
    btn.className = 'gallery-item'; btn.dataset.kind = kind; btn.dataset.id = id; if (owner) btn.dataset.owner = owner;
    if (title) btn.title = title;
    btn.innerHTML = `<div class="gallery-thumb"><img alt=""></div><div class="gallery-meta"><div class="gallery-code">${esc(code)}</div><div class="gallery-name">${esc(name)}</div><div class="gallery-spec">${esc(spec)}</div></div>`;
    btn.querySelector('img').alt = name;
    btn.addEventListener('click', () => { if (state.mode === 'gallery') selectForm(kind === 'builtin' ? { kind, id } : { kind, id, owner }); });
    thumbFor(thumbKey, parts, btn.querySelector('img'));
    return btn;
  }
  function galleryShindo(F) {
    if (F.settle && F.settle.grade === 3) return T('自重で崩れる恐れ', 'may fail under own weight');
    let worst = 5;
    for (const r of ['std']) {
      if (!F.free || !F.free[r]) return null;
      const rs = LEVELS.map(L => F.free[r][L.I.toFixed(2)]); if (rs.some(x => !x)) return null;
      const ff = rs.findIndex(x => x.grade === 3); worst = Math.min(worst, ff < 0 ? 5 : ff);
    }
    return worst === 5 ? T('震度7でも倒れない', 'stands up to JMA 7') : worst === 0 ? T('震度5弱で倒れる恐れ', 'at risk at JMA 5 Lower') : T(`震度${LEVELS[worst - 1].label}まで倒れない`, `stands up to JMA ${LEVELS[worst - 1].label}`);
  }
  function buildGallery() {
    galleryList.innerHTML = '';
    const saved = Store.list();
    const h1 = document.createElement('div'); h1.className = 'gallery-section';
    h1.textContent = T(`みんなの形（${saved.length}）` + (Store.mode() === 'db' ? ' · 共有' : ' · このブラウザ'), `Forms (${saved.length})` + (Store.mode() === 'db' ? ' · shared' : ' · this browser'));
    galleryList.appendChild(h1);
    const note = document.createElement('div'); note.className = 'gallery-empty';
    note.textContent = saved.length ? T('どの形も、誰でも名前の変更・形の編集・複製・削除ができます。新しい形は「つくる」から追加します。', 'Anyone can rename, edit, duplicate or delete any form. Add new forms from Build.')
      : T('まだ形がありません。「つくる」で形をつくって保存すると、ここに並びます。', 'No forms yet. Forms you make and save in Build appear here.');
    galleryList.appendChild(note);
    const TD = window.FH_DYN && window.FH_DYN[panelKey()];
    saved.forEach(f => {
      const d = f.data, n = d.parts ? d.parts.length : 0, pk = presetKey({ kind: 'saved', id: f.id, owner: f.owner });
      let spec = T(`${n} 枚`, `${n} panels`) + (d.bodies && d.bodies.length > 1 ? T(` · ${d.bodies.length}個の塊`, ` · ${d.bodies.length} shells`) : '');
      const ms = !DESIGN && pk && TD && TD[pk] ? galleryShindo(TD[pk]) : null; if (ms) spec += ` · ${ms}`;
      galleryList.appendChild(galleryItem('saved', f.id, f.owner, DESIGN && Store.author(f) === 'FitHouse' ? 'F.I.T' : Store.author(f), formTitle(f), spec, d.parts || [], 'saved:' + f.owner + '/' + f.id + '@' + d.updatedAt, ms ? T('耐震の目安＝標準の揺れで、倒れずに耐えた最大の震度（地面に置いただけ・摩擦0.40）', 'Seismic rating = the highest JMA intensity survived in the standard ground motion (resting on the ground, friction 0.40)') : ''));
    });
    if (!TD && (D.dynPrecomputed || []).includes(panelKey())) loadDyn(panelKey()).then(t => { if (t && state.mode === 'gallery') { buildGallery(); updateUI(); } });
    if (state.mode === 'gallery') { leftPanelBadge.textContent = `${saved.length} FORMS`; leftPanelBadge.hidden = false; }
    markActive();
  }

  // ------------------------------------------------------------------ export / import & actions on the shown form
  function downloadBlob(filename, content, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function exportJSON() {
    if (!current || !current.parts) return;
    const f = current.sel ? Store.get(current.sel.owner, current.sel.id) : null;
    const bodies = f && f.data && f.data.bodies ? f.data.bodies
      : (state.mode === 'create' && custom.bodies.length ? custom.bodies.map(b => ({ cubes: [...b.cubes].map(s => s.split(',').map(Number)), off: b.off, locked: true, ...(DESIGN ? { mods: modsOf(b).map(m => m.join(';')) } : {}) }))
        : FH.partsToBodies(current.parts).map(b => ({ cubes: b.cubes, off: b.off, locked: true })));
    const removedParts = state.mode === 'create' && custom.tiled ? custom.tiled.filter(p => custom.removed.includes(pkey(p))) : f && f.data && f.data.removedParts ? f.data.removedParts : [];
    const payload = { format: 'fithouse-v1', name: current.title || 'fithouse', panel: [state.panel.a, state.panel.t], parts: current.parts, bodies };
    const floors = f && f.data && f.data.floors ? f.data.floors : state.mode === 'create' && custom.floors > 1 && maxTiers() > 1 ? Math.min(custom.floors, maxTiers()) : 0;
    if (floors > 1) payload.floors = floors;
    if (removedParts.length) payload.removedParts = removedParts;
    const safeName = (current.title || 'fithouse').replace(/[\\/:*?"<>|]/g, '_');
    downloadBlob(safeName + '.json', JSON.stringify(payload, null, 2), 'application/json');
  }
  // DXF (AutoCAD R12, mm, 1:1): every panel is its own polyface mesh, so CAD software sees each panel as a separate
  // object. Layers by role (floor / wall / roof) and, when a shaking result is shown, an entity colour by joint slip.
  function exportDXF() {
    if (!A || !A.basePos || !current || !current.parts) return;
    const pos = A.basePos, parts = A.parts, out = [], NV = A.NV, plan = FH.cutPlan(parts);
    const g = (c, v) => { out.push(String(c), String(v)); };
    const zFloor = Math.min(...parts.map(p => p[8]));
    const roleOf = p => { const u = p.slice(0, 3), v = p.slice(3, 6), nz = u[0] * v[1] - u[1] * v[0]; return !nz ? 'WALL' : p[8] === zFloor ? 'FLOOR' : 'ROOF'; };
    const WOOD = 31;      // ACI 31 (255,191,127): the closest DXF colour to the panels' wood tone; all panels plain wood, no result colours
    const layerOf = pi => 'FH_' + roleOf(parts[pi]) + (plan && plan.typeOf[pi] >= 0 ? '_' + typeName(plan.typeOf[pi]) : '');   // trimmed panels: one layer per type (FH_WALL_A ...)
    const LAYERS = [...new Set(['FH_FLOOR', 'FH_WALL', 'FH_ROOF', ...parts.map((_, i) => layerOf(i))])].map(l => [l, WOOD]);
    const f = v => (Math.round(v * 1000) / 1000).toString();
    g(999, (DESIGN ? 'F.I.T' : 'FitHouse') + ' panels - units: millimetres, scale 1:1, Z up. One POLYLINE polyface mesh per panel, wood colour (ACI 31) by layer.');
    g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(9, '$INSUNITS'); g(70, 4); g(9, '$MEASUREMENT'); g(70, 1); g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'TABLES');
    g(0, 'TABLE'); g(2, 'LTYPE'); g(70, 1); g(0, 'LTYPE'); g(2, 'CONTINUOUS'); g(70, 0); g(3, 'Solid line'); g(72, 65); g(73, 0); g(40, 0.0); g(0, 'ENDTAB');
    g(0, 'TABLE'); g(2, 'LAYER'); g(70, LAYERS.length);
    LAYERS.forEach(([name, col]) => { g(0, 'LAYER'); g(2, name); g(70, 0); g(62, col); g(6, 'CONTINUOUS'); });
    g(0, 'ENDTAB'); g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'ENTITIES');
    A.order.forEach((pi, n) => {
      const layer = layerOf(pi);
      const vid = new Map(), verts = [], tris = [];
      for (let k = 0; k < NV; k++) {
        const i = 3 * (n * NV + k), x = pos[i] * 1000, y = -pos[i + 2] * 1000, z = pos[i + 1] * 1000;
        const key = f(x) + ',' + f(y) + ',' + f(z);
        let id = vid.get(key); if (id == null) { id = verts.length; vid.set(key, id); verts.push([x, y, z]); }
        if (k % 3 === 2) { const t = [vid.get(keyAt(n, k - 2)), vid.get(keyAt(n, k - 1)), id]; if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) tris.push(t); }
      }
      // hide the diagonals of flat faces: an edge shared with a coplanar triangle is drawn invisible
      const nrm = tris.map(([a, b, c]) => { const A1 = verts[a], B1 = verts[b], C1 = verts[c], u = [B1[0] - A1[0], B1[1] - A1[1], B1[2] - A1[2]], v = [C1[0] - A1[0], C1[1] - A1[1], C1[2] - A1[2]], w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...w) || 1; return w.map(x => x / l); });
      const edges = new Map();
      tris.forEach((t, ti) => { for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3], k = Math.min(a, b) + ',' + Math.max(a, b); (edges.get(k) || edges.set(k, []).get(k)).push(ti); } });
      const hidden = (t, ti, e) => { const a = t[e], b = t[(e + 1) % 3]; return (edges.get(Math.min(a, b) + ',' + Math.max(a, b)) || []).some(tj => tj !== ti && nrm[tj][0] * nrm[ti][0] + nrm[tj][1] * nrm[ti][1] + nrm[tj][2] * nrm[ti][2] > 0.9999); };
      g(0, 'POLYLINE'); g(8, layer); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, 64); g(71, verts.length); g(72, tris.length);
      verts.forEach(v => { g(0, 'VERTEX'); g(8, layer); g(10, f(v[0])); g(20, f(v[1])); g(30, f(v[2])); g(70, 192); });
      tris.forEach((t, ti) => {
        g(0, 'VERTEX'); g(8, layer); g(10, 0); g(20, 0); g(30, 0); g(70, 128);
        for (let e = 0; e < 3; e++) g(71 + e, (hidden(t, ti, e) ? -1 : 1) * (t[e] + 1));
      });
      g(0, 'SEQEND'); g(8, layer);
    });
    g(0, 'ENDSEC'); g(0, 'EOF');
    function keyAt(nn, k) { const i = 3 * (nn * NV + k); return f(pos[i] * 1000) + ',' + f(-pos[i + 2] * 1000) + ',' + f(pos[i + 1] * 1000); }
    const safeName = (current.title || 'fithouse').replace(/[\\/:*?"<>|]/g, '_');
    downloadBlob(safeName + '.dxf', out.join('\r\n') + '\r\n', 'application/dxf');
  }
  function actionBtn(label, fn, cls, title) { const b = document.createElement('button'); b.className = 'tool-pill' + (cls ? ' ' + cls : ''); b.textContent = label; if (title) b.title = title; b.addEventListener('click', fn); return b; }
  let confirmDelete = false, confirmDelTimer = null;
  function resetConfirmDelete() { confirmDelete = false; if (confirmDelTimer) { clearTimeout(confirmDelTimer); confirmDelTimer = null; } }
  function renderActions() {
    stageActions.innerHTML = '';
    if (!current || !current.parts || !current.parts.length) return;
    if (state.mode === 'gallery') {
      const sel = state.sel;
      const delBtn = fn => actionBtn(confirmDelete ? T('もう一度押すと削除', 'Click again to delete') : T('削除', 'Delete'), async () => {
        if (!confirmDelete) { confirmDelete = true; renderActions(); confirmDelTimer = setTimeout(() => { resetConfirmDelete(); renderActions(); }, 3000); return; }
        resetConfirmDelete();
        try { await fn(); selectForm(firstForm()); } catch (e) { verdictText.textContent = T('削除できませんでした：', 'Could not delete: ') + (e && e.code === 'invalid_argument' || e && e.code === 'permission_denied' ? T('このページを編集できる権限がありません（閲覧のみの共有）。', 'you only have view access to this page.') : (e.message || e)); }
      }, 'danger');
      const f = sel && Store.get(sel.owner, sel.id);
      if (f) {
        stageActions.appendChild(actionBtn(T('名前を変更', 'Rename'), showRename));
        stageActions.appendChild(actionBtn(T('形を編集', 'Edit form'), () => openEditor({ name: formTitle(f), parts: f.data.parts, bodies: f.data.bodies, floors: f.data.floors, removedParts: f.data.removedParts, id: f.id, owner: f.owner })));
        stageActions.appendChild(actionBtn(T('複製', 'Duplicate'), () => openEditor({ name: formTitle(f) + T(' のコピー', ' (copy)'), parts: f.data.parts, bodies: f.data.bodies, floors: f.data.floors, removedParts: f.data.removedParts, id: null })));
        stageActions.appendChild(delBtn(() => Store.remove(f)));
      }
    }
    if (!DESIGN && (state.mode === 'gallery' || custom.tiled)) {      // F.I.T: one 「DXF出力」 in the side panel (dxfBtn)
      stageActions.appendChild(actionBtn('JSON', exportJSON, null, T('JSON形式で保存', 'Export as JSON')));
      stageActions.appendChild(actionBtn('DXF', exportDXF, null, T('DXF形式で書き出す（実寸・mm、パネル1枚ずつ独立、木の色）', 'Export as DXF (full size in mm, every panel a separate object, wood colour)')));
    }
  }
  function showRename() {
    const f = Store.get(state.sel.owner, state.sel.id); if (!f) return;
    stageNameInput.value = formTitle(f); stageNameInput.hidden = false; stageFormName.hidden = true; stageNameInput.focus(); stageNameInput.select();
  }
  function hideRename() { stageNameInput.hidden = true; stageFormName.hidden = false; }
  async function commitRename() {
    if (stageNameInput.hidden) return;
    const f = Store.get(state.sel.owner, state.sel.id), name = stageNameInput.value.trim();
    hideRename();
    if (!f || !name || name === f.data.name || name === formTitle(f)) { updateUI(); return; }
    try { await Store.save(f.id, Object.assign({}, f.data, { name }), f.owner); current.title = name; } catch (e) { verdictText.textContent = T('保存できませんでした：', 'Could not save: ') + (e.message || e); }
    updateUI();
  }
  stageNameInput.addEventListener('keydown', e => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') { hideRename(); updateUI(); } });
  stageNameInput.addEventListener('blur', commitRename);
  if (DESIGN) { importFormBtn.remove(); importFileInput.remove(); }      // F.I.T reads no files
  importFormBtn.addEventListener('click', () => { importFileInput.value = ''; importFileInput.click(); });
  importFileInput.addEventListener('change', async () => {
    const file = importFileInput.files && importFileInput.files[0];
    if (!file) return;
    try {
      const obj = JSON.parse(await file.text());
      if (!obj || !Array.isArray(obj.parts) || !obj.parts.length || !obj.parts.every(p => Array.isArray(p) && p.length >= 10 && p.every(Number.isFinite))) {
        throw new Error(DESIGN ? T('このアプリで使えるJSONデータではありません。', 'Not a JSON file this app can read.') : T('有効なFitHouse JSONデータではありません。', 'Not a valid FitHouse JSON file.'));
      }
      const keepPart = p => p.length >= 13 ? (p[13] === 1 ? p.slice(0, 14) : p.slice(0, 13)) : [...p.slice(0, 10), ...FH.partOff(p)];
      const parts = obj.parts.map(keepPart);
      const name = String(obj.name || file.name.replace(/\.json$/i, '') || T('読み込んだ形', 'Imported form')).slice(0, 40);
      const panel = Array.isArray(obj.panel) && obj.panel.length === 2 && Number.isFinite(obj.panel[0]) && Number.isFinite(obj.panel[1]) ? obj.panel : [state.panel.a, state.panel.t];
      const data = { name, parts, panel };
      if (Array.isArray(obj.bodies)) data.bodies = obj.bodies;
      if (Array.isArray(obj.removedParts) && obj.removedParts.every(p => Array.isArray(p) && p.length >= 10 && p.every(Number.isFinite)))
        data.removedParts = obj.removedParts.map(keepPart);
      if (obj.floors > 1 && obj.floors <= 3) data.floors = Math.round(obj.floors);
      const r = await Store.save(null, data);
      if (DESIGN && state.mode !== 'gallery') enterGallery();      // read while building: shown in the gallery, the blocks are kept
      await selectForm({ kind: 'saved', id: r.id, owner: r.owner });
    } catch (e) {
      verdictText.textContent = T('読み込めませんでした：', 'Could not import: ') + (e && e.message || e);
    }
  });

  // ------------------------------------------------------------------ create mode (blocks on the lattice, several bodies)
  const custom = { id: null, owner: null, bodies: [], active: 0, history: [], future: [], pendingNew: false, tiled: null, removed: [], retake: [], removeMode: false, floors: 1 };
  // block colours by tiling check: blue = panels can close it, red = they cannot, wood = still checking
  const STATUS_COL = { ok: 0x4f86e8, ng: 0xeb4721, overlap: 0xf2c230, checking: 0xd8b98f, unknown: 0xb9b4bf };
  const blockMats = {};
  const blockMat = (status, bi) => {
    const k = status + bi % 4;
    if (!blockMats[k]) blockMats[k] = new THREE.MeshStandardMaterial({ color: new THREE.Color(STATUS_COL[status]).multiplyScalar(BODY_TONES[bi % 4]), roughness: 0.75, transparent: true, opacity: 0.9 });
    return blockMats[k];
  };
  const blockEdgeMat = new THREE.LineBasicMaterial({ color: 0x5f5a66, transparent: true, opacity: 0.45 });
  const activeEdgeMat = new THREE.LineBasicMaterial({ color: 0x171717, transparent: true, opacity: 0.9 });
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x8e9bb0, transparent: true, opacity: 0.3, depthWrite: false });   // still checking: light neutral, never black
  const k3 = c => c.join(',');
  let boxGeo = null, boxEdges = null;
  function blockGeo() {
    const s = state.panel.a / 1000;
    if (!boxGeo || boxGeo.userData.s !== s) {
      if (boxGeo) boxGeo.dispose();
      if (boxEdges) boxEdges.dispose();
      boxGeo = new THREE.BoxGeometry(s, s, s); boxGeo.userData.s = s; boxEdges = new THREE.EdgesGeometry(boxGeo);
    }
    return boxGeo;
  }
  const blockMM = (c, off) => [0, 1, 2].map(k => c[k] * state.panel.a + off[k] * state.panel.t);    // min corner (mm); bodies shift by whole thicknesses
  function cubeToDisp(c, off) { const m = blockMM(c, off), h = state.panel.a / 2; return [(m[0] + h) / 1000, (m[2] + h) / 1000, -(m[1] + h) / 1000]; }

  // the block in hand, in cells: the slab lies flat or stands (slabDir = the axis it is one cell thick along), the bar points along barDir
  const brushSize = () => state.brush === '1' ? [1, 1, 1] : state.brush === 'slab' ? [0, 1, 2].map(k => k === state.slabDir ? 1 : 3) : state.brush === 'bar' ? [0, 1, 2].map(k => k === state.barDir ? 3 : 1) : [3, 3, 3];
  function removeCells(pk, b) {
    const B = brushSize();
    const nrm = pk.normal.map(x => -x), base = brushCells(pk.remove, nrm);
    const lo0 = [0, 1, 2].map(k => Math.min(...base.map(c => c[k])));
    const shifts = [0, 1, 2].map(k => nrm[k] !== 0 || B[k] === 1 ? [0] : [-1, 0, 1]);     // slide only across the clicked face, keeping the clicked cell inside
    let best = null, bestN = -1;
    for (const sx of shifts[0]) for (const sy of shifts[1]) for (const sz of shifts[2]) {
      const lo = [lo0[0] + sx, lo0[1] + sy, lo0[2] + sz], cells = [];
      for (let x = 0; x < B[0]; x++) for (let y = 0; y < B[1]; y++) for (let z = 0; z < B[2]; z++) { const c = [lo[0] + x, lo[1] + y, lo[2] + z]; if (b.cubes.has(k3(c))) cells.push(c); }
      if (!cells.some(c => c[0] === pk.remove[0] && c[1] === pk.remove[1] && c[2] === pk.remove[2])) continue;
      const nC = cells.length - (sx || sy || sz ? 0.5 : 0);   // prefer the centred box on ties
      if (nC > bestN) { bestN = nC; best = cells; }
    }
    return best || base.filter(c => b.cubes.has(k3(c)));
  }
  function brushCells(anchor, normal) {
    const B = brushSize();
    const start = anchor.slice(), out = [];
    for (let k = 0; k < 3; k++) {
      if (normal && normal[k] !== 0) { if (normal[k] < 0) start[k] -= B[k] - 1; }
      else if (B[k] === 3) start[k] = state.snap3 ? Math.floor(start[k] / 3) * 3 : start[k] - 1;   // centred on the hovered cell (1-cell steps), or snapped to the 3-cell grid
    }
    for (let x = 0; x < B[0]; x++) for (let y = 0; y < B[1]; y++) for (let z = 0; z < B[2]; z++) out.push([start[0] + x, start[1] + y, start[2] + z]);
    return out;
  }
  function renderBlocks() {
    if (blockGroup) { assemblyGroup.remove(blockGroup); blockGroup.children.forEach(o => { if (o.userData.iface) o.geometry.dispose(); }); }
    blockGroup = new THREE.Group(); const geo = blockGeo();
    custom.bodies.forEach((b, bi) => {
      for (const s of b.cubes) {
        const c = s.split(',').map(Number);
        const m = new THREE.Mesh(geo, blockMat(bodyStatus(b).status, bi)); m.position.set(...cubeToDisp(c, b.off)); m.castShadow = true; m.receiveShadow = true; m.userData = { body: bi, cell: c };
        m.add(new THREE.LineSegments(boxEdges, bi === custom.active && custom.bodies.length > 1 ? activeEdgeMat : blockEdgeMat));
        blockGroup.add(m);
      }
      addIfaceGlow(b);
    });
    assemblyGroup.add(blockGroup); placeGround();
    if (state.sectionCut) applySection();
  }
  // storeys: once the layout check has run, the cells where two panels overlap when built glow pink (seen through the blocks),
  // the same marking as the overlapping corners of a single shell after the layout
  const IFACE_PINK = 0xff4fd8;
  const ifaceMats = { band: new THREE.MeshBasicMaterial({ color: IFACE_PINK, transparent: true, opacity: 0.9 }),
    ghost: new THREE.MeshBasicMaterial({ color: IFACE_PINK, transparent: true, opacity: 0.35, depthTest: false, depthWrite: false }),
    line: new THREE.LineBasicMaterial({ color: 0xff2bc4, transparent: true, opacity: 0.9, depthTest: false }) };
  function storeyOverlapCells(parts) {
    const own = new Map(), out = [];
    parts.forEach((p, pi) => { const o = FH.partOff(p); for (const c of FH.partCells(p)) { const k = c.join(','), q = own.get(k); if (q === undefined) own.set(k, pi); else if (q !== pi && q !== -1) { out.push({ c, o }); own.set(k, -1); } } });
    return out;
  }
  function addIfaceGlow(b) {
    if (custom.floors < 2 || !b.base || b.baseKey !== custom.floors + '|' + cubesKey(b) || !b.base.some(p => p[13] === 1)) return;
    const t = state.panel.t, pad = 3;
    for (const { c, o } of storeyOverlapCells(b.base)) {
      const lo = [0, 1, 2].map(k => FH.realX(metric, c[k], o[k]) + b.off[k] * t - pad), hi = [0, 1, 2].map(k => FH.realX(metric, c[k] + 1, o[k]) + b.off[k] * t + pad);
      const g = new THREE.BoxGeometry((hi[0] - lo[0]) / 1000, (hi[2] - lo[2]) / 1000, (hi[1] - lo[1]) / 1000);
      g.translate((lo[0] + hi[0]) / 2000, (lo[2] + hi[2]) / 2000, -(lo[1] + hi[1]) / 2000);
      const band = new THREE.Mesh(g, ifaceMats.band), ghost = new THREE.Mesh(g, ifaceMats.ghost), edge = new THREE.LineSegments(new THREE.EdgesGeometry(g), ifaceMats.line);
      ghost.renderOrder = 6; edge.renderOrder = 7;
      for (const m of [band, ghost, edge]) { m.raycast = () => {}; m.userData.iface = true; blockGroup.add(m); }
    }
  }

  // ---- automatic tiling check (runs after every edit, in the background worker)
  const checkCache = new Map();     // cubesKey -> {status, reason, parts}
  const cubesKey = b => [...b.cubes].sort().join(';');
  // storeys (2階建・3階建): the shells actually laid out for a body — one per storey piece, or the whole body
  function bodySplit(b) {
    const key = custom.floors + '|' + cubesKey(b);
    if (b._split && b._split.key === key) return b._split.sp;
    const sp = FH.storeySplit([...b.cubes].map(s => s.split(',').map(Number)), custom.floors);
    sp.units.forEach(u => { u.key = u.cubes.map(k3).sort().join(';'); });
    b._split = { key, sp }; return sp;
  }
  function joinBase(b, sp, partsPer) {
    if (!sp.levels.length) return partsPer[0];
    return FH.joinStoreys([...b.cubes].map(s => s.split(',').map(Number)), sp, partsPer);
  }
  function bodyStatus(b) {
    const cs = bodySplit(b).units.map(u => checkCache.get(u.key));
    if (cs.some(c => c && c.relaxPending)) return { status: 'checking' };
    const ovs = cs.filter(c => c && c.status === 'overlap');
    const ov = ovs.length === 1 && cs.length === 1 ? ovs[0] : ovs.length ? { status: 'overlap', overlaps: ovs.flatMap(c => c.overlaps || []) } : null;
    if (b.base) return ov || { status: 'ok' };
    if (cs.some(c => !c)) return { status: 'checking' };
    return cs.find(c => c.status === 'ng') || cs.find(c => c.status === 'unknown') || ov || { status: 'ok' };
  }
  const maxTiers = () => Math.max(1, ...custom.bodies.filter(b => b.cubes.size).map(b => FH.storeyLevels([...b.cubes].map(s => s.split(',').map(Number)), 3).length + 1));
  let checkTimer = null, checkRunning = false, checkSeq = 0;
  // cache entries: exact layout -> 'ok'; none -> 'ng' + relaxPending, then the layout with the fewest overlapping
  // corner cubes -> 'overlap' (yellow), or 'ng' if even that fails
  const exactEntry = r => r.ok ? { status: 'ok', parts: r.parts } : r.reason === 'timeout' ? { status: 'unknown', reason: 'timeout' } : r.reason === 'infeasible' ? { status: 'ng', reason: 'infeasible', relaxPending: true } : { status: 'ng', reason: r.reason };
  const relaxEntry = r => r.ok ? { status: 'overlap', parts: r.parts, overlaps: r.overlaps } : r.reason === 'timeout' ? { status: 'unknown', reason: 'timeout' } : { status: 'ng', reason: 'infeasible' };
  const keyCubes = key => key.split(';').map(s => s.split(',').map(Number));
  function scheduleCheck() { clearTimeout(checkTimer); checkTimer = setTimeout(runCheck, 250); }
  async function runCheck() {
    if (state.mode !== 'create') return;
    const seq = ++checkSeq;
    if (checkRunning) { tilePool.cancel(); checkRunning = false; }
    for (const b of custom.bodies) {
      if (b.base || !b.cubes.size) continue;
      const sp = bodySplit(b), bkey = cubesKey(b), fl = custom.floors;
      for (const u of sp.units) {
      const key = u.key;
      let c = checkCache.get(key);
      for (let pass = 0; pass < 2 && (!c || c.relaxPending); pass++) {
        const cubes = keyCubes(key);
        if (!c) { const quick = FH.tilingProblem(cubes); if (quick.error) { c = { status: 'ng', reason: quick.error }; checkCache.set(key, c); break; } }
        checkRunning = true;
        try {
          const relax = !!(c && c.relaxPending);
          const r = await tilePool.call({ type: 'tile', cubes, timeLimit: relax ? 30 : 20, relax });
          c = relax ? relaxEntry(r) : exactEntry(r);
        } catch (e) {
          if (seq !== checkSeq) return;                 // superseded by a newer edit
          c = { status: 'unknown', reason: 'error', msg: engineError(e) };
        } finally { if (seq === checkSeq) checkRunning = false; }
        checkCache.set(key, c);
        if (seq !== checkSeq) return;
        if (!custom.tiled) { renderBlocks(); refreshCreateStatus(); }
      }
      if (seq !== checkSeq) return;
      }
      const cs = sp.units.map(u => checkCache.get(u.key));
      if (cubesKey(b) === bkey && custom.floors === fl && cs.every(c => c && (c.status === 'ok' || c.status === 'overlap'))) { b.base = joinBase(b, sp, cs.map(c => c.parts)); b.baseKey = fl + '|' + bkey; }
      if (!custom.tiled) { renderBlocks(); refreshCreateStatus(); }
    }
    if (seq === checkSeq && !custom.tiled) { renderBlocks(); refreshCreateStatus(); }
  }

  function snapshotBodies() { return custom.bodies.map(b => ({ cubes: new Set(b.cubes), off: b.off.slice(), locked: b.locked, base: b.base, baseKey: b.baseKey, mods: b.mods })); }
  function pushHistory() { custom.history.push({ bodies: snapshotBodies(), active: custom.active }); if (custom.history.length > 100) custom.history.shift(); custom.future = []; updateHistoryBtns(); }
  const docNow = () => ({ id: custom.id, owner: custom.owner, name: custom.name, floors: custom.floors });
  function restoreSnap(h) {
    if (h.doc) {       // a reset is undone or redone: the name, the saved form and the storeys go with it
      Object.assign(custom, h.doc); formNameInput.value = custom.name || '';
      leftPanelTitle.textContent = custom.id ? T('形を編集', 'Edit form') : T('自分でつくる', 'Build your own');
    }
    custom.bodies = h.bodies.map(b => ({ cubes: new Set(b.cubes), off: b.off.slice(), locked: b.locked, base: b.base, baseKey: b.baseKey, mods: b.mods }));
    custom.bodies.forEach(b => { if (b.base && b.baseKey && b.baseKey !== custom.floors + '|' + cubesKey(b)) b.base = null; });   // laid out for another number of storeys
    custom.active = h.active; customChanged(); if (h.doc) updateSaveBtn(); }
  function undo() {
    if (custom.tiled && custom.removed.length) { stopShake(); custom.retake.push(custom.removed.pop()); showTiled(); return; }   // after taking panels out, undo puts the last one back
    if (!custom.history.length) return; const h = custom.history.pop(); custom.future.push({ bodies: snapshotBodies(), active: custom.active, doc: h.doc && docNow() }); restoreSnap(h); updateHistoryBtns(); }
  function redo() {
    if (custom.tiled && custom.retake.length) { stopShake(); custom.removed.push(custom.retake.pop()); showTiled(); return; }   // take the panel out again
    if (!custom.future || !custom.future.length || (custom.tiled && custom.removed.length)) return; const h = custom.future.pop(); custom.history.push({ bodies: snapshotBodies(), active: custom.active, doc: h.doc && docNow() }); restoreSnap(h); updateHistoryBtns(); }
  function updateHistoryBtns() { const u = document.getElementById('undoBtn'), r = document.getElementById('redoBtn'); if (u) u.disabled = !custom.history.length && !(custom.tiled && custom.removed.length); if (r) r.disabled = !(custom.future && custom.future.length) && !(custom.tiled && custom.retake.length); }

  function updateResetBtn() { if (DESIGN) $('resetBlocksBtn').disabled = !custom.id && !custom.name && !custom.bodies.some(b => b.cubes.size); }

  function surfaceCount(b) { const sp = bodySplit(b); return sp.units.reduce((n, u) => n + FH.surfaceOf(u.cubes).size, 0) - sp.iface.length; }
  function updateTileBtn() {
    const st = custom.bodies.filter(b => b.cubes.size).map(b => bodyStatus(b));
    const busy = tileBusy;
    tileBtn.classList.remove('ready', 'done');
    if (busy) return;
    if (custom.tiled) { tileBtn.classList.add('done'); tileBtnText.textContent = T('割り付け済み', 'Panels laid out'); tileBtn.title = T('形をクリックするとブロック表示に戻ります', 'Click the form to go back to blocks'); tileBtn.disabled = true; return; }
    tileBtn.disabled = !st.length;
    if (!st.length) tileBtnText.textContent = T('パネルを割り付ける', 'Lay out panels');
    else if (st.some(x => x.status === 'ng')) tileBtnText.textContent = T('パネルを割り付ける（赤い塊は組めません）', 'Lay out panels (red shells cannot be built)');
    else if (st.some(x => x.status === 'checking')) tileBtnText.textContent = T('パネルを割り付ける', 'Lay out panels');
    else { tileBtnText.textContent = T('パネルを割り付ける', 'Lay out panels'); tileBtn.classList.add('ready'); }
  }
  // ---- storeys: offered once blocks are stacked two or three 3-cell tiers high
  const storeyBox = $('storeyBox');
  function updateStoreyUI() {
    if (!storeyBox) return;
    const n = state.mode === 'create' ? maxTiers() : 1;
    storeyBox.hidden = n < 2;
    const eff = Math.min(custom.floors, n);
    storeyBox.querySelectorAll('[data-floors]').forEach(btn => {
      const f = +btn.dataset.floors; btn.hidden = f > n;
      btn.classList.toggle('active', f === eff); btn.setAttribute('aria-pressed', String(f === eff));
    });
  }
  if (storeyBox) storeyBox.querySelectorAll('[data-floors]').forEach(btn => btn.addEventListener('click', () => {
    const f = +btn.dataset.floors; if (Math.min(custom.floors, maxTiers()) === f && custom.floors === f) return;
    custom.floors = f;
    custom.bodies.forEach(b => { if (FH.storeyLevels([...b.cubes].map(s => s.split(',').map(Number)), 3).length) { b.base = null; b.optimized = false; } });
    customChanged();
  }));
  function refreshCreateStatus(msg) {
    updateTileBtn(); updateStoreyUI(); updateResetBtn();
    if (msg) { createStatus.textContent = msg; return; }
    const nb = custom.bodies.filter(b => b.cubes.size).length;
    if (!nb) { createStatus.textContent = (DESIGN && TOUCH ? T('まだブロックがありません。地面をタップしてください。', 'No blocks yet. Tap the ground to start.') : T('まだブロックがありません。地面をクリックしてください。', 'No blocks yet. Click the ground to start.')); return; }
    if (custom.tiled) {
      const nO = A && A.overlapCells ? A.overlapCells.length : 0, nSh = (shownParts() || []).filter(p => p[13] === 1).length;
      const plan = nO ? curPlan() : null, nT = plan ? plan.types.length : 0, nP = plan ? plan.types.reduce((a, t) => a + t.parts.length, 0) : 0;
      createStatus.textContent = (nO ? T(`ピンクは、実際に組んだときにパネルが重なる所（${nO}か所、${state.panel.t}mm角）です。垂直の面で切り分け、重なる2枚を両方とも削って組みます。新しく必要なパネルは${nT}種類（${nP}枚）で、形と寸法は${DESIGN ? '3Dの上の「新しいパネル」' : '右の「新しく必要なパネル」'}に出ています。`, `Pink marks where panels overlap once built (${nO} spot${nO > 1 ? 's' : ''}, ${state.panel.t} mm cubes). The overlap is divided by upright planes, and both panels are trimmed. That needs ${nT} new panel type${nT > 1 ? 's' : ''} (${nP} panels); see ${DESIGN ? '“New panels” over the 3D view' : '“New panels needed” on the right'}.`) : '')
        + (nSh ? T(`${nO ? ' ' : ''}下の階の天井と上の階の床は、同じパネル（${nSh}枚）を兼ねています（2枚重ねにはしていません）。`, `${nO ? ' ' : ''}The ceiling below and the floor above are the same panels (${nSh}); no second layer is stacked.`) : '');
      return; }
    let F = 0; custom.bodies.forEach(b => { if (b.cubes.size) F += surfaceCount(b); });
    const st = custom.bodies.filter(b => b.cubes.size).map(b => bodyStatus(b));
    const nOk = st.filter(x => x.status === 'ok').length, ng = st.filter(x => x.status === 'ng'), nChk = st.filter(x => x.status === 'checking').length;
    const errItem = st.find(x => x.status === 'unknown' && x.reason === 'error');
    const ovs = st.filter(x => x.status === 'overlap'), nOv = ovs.reduce((s, x) => s + (x.overlaps ? x.overlaps.length : 0), 0);
    let head;
    if (nChk) head = T('確認中…（組めるかどうかを自動で調べています）', 'Checking… (testing automatically whether panels can close it)');
    else if (ng.length) head = T((nb > 1 ? `赤い塊（${ng.length}/${nb}）は` : '赤のため、') + 'パネルで組めません：', (nb > 1 ? `Red shells (${ng.length} of ${nb}) ` : 'Red: this form ') + 'cannot be built from the panels. ') + reason(ng[0].reason);
    else if (errItem) head = T('割り付けの確認でエラーが起きました：', 'Layout check error: ') + (errItem.msg || reason('error'));
    else if (nOk === nb) head = T('青：この形はパネルで組めます。「パネルを割り付ける」で並べ方を表示します。', 'Blue: the panels can build this form. Press “Lay out panels” to see how.');
    else if (nOk + ovs.length === nb) head = T(`黄：1つの殻として組めますが、どの並べ方でも、パネルの角（${state.panel.t}mm角）が${nOv}か所で重なります。「パネルを割り付ける」で、重なる所を光らせて表示します。`,
      `Yellow: it closes as one shell, but in every layout panel corners (${state.panel.t} mm cubes) overlap in ${nOv} place${nOv > 1 ? 's' : ''}. Press “Lay out panels” to see them highlighted.`);
    else head = T('一部の塊は、時間内に組めるかどうか判定できませんでした（灰色）。「パネルを割り付ける」でもう一度試せます。', 'For some shells the check ran out of time (grey). Press “Lay out panels” to try again.');
    const nFl = Math.max(1, ...custom.bodies.filter(b => b.cubes.size).map(b => bodySplit(b).levels.length + 1));
    const flTxt = nFl > 1 ? T(` ${nFl}階建：階の境目には、下の階の天井と上の階の床を兼ねるパネルを1枚だけ入れます（2枚重ねにはしません）。ピンクは、実際に組んだときにパネルが重なる所です。`, ` ${nFl} storeys: at each storey level one panel serves as both the ceiling below and the floor above (never two stacked layers). Pink marks where panels overlap once built.`) : '';
    createStatus.textContent = head + T(` 表面 ${F} マス・パネル約 ${Math.round(F / 3)} 枚` + (nb > 1 ? `・${nb}個の塊` : '') + '。', ` Surface ${F} cells, about ${Math.round(F / 3)} panels` + (nb > 1 ? `, ${nb} shells` : '') + '.') + flTxt
      + T(custom.pendingNew ? ' 次にクリックした場所から、別の塊を積み始めます。' : '', custom.pendingNew ? ' Your next click starts a separate shell.' : '');
  }
  // ---- taking panels out after the layout: custom.tiled keeps every panel, custom.removed the keys of those taken out
  const pkey = p => p.join(',');
  function shownParts() {
    if (!custom.tiled) return null;
    const R = new Set(custom.removed);
    return R.size ? custom.tiled.filter(p => !R.has(pkey(p))) : custom.tiled;
  }
  function showTiled() {        // show the laid-out panels that are still in place, with the analysis hooked to exactly them
    const shown = shownParts(); if (!shown) return;
    current = { title: custom.name || T('オリジナル形状', 'Custom form'), parts: null };
    showParts(shown, { keepOrigin: true, keepCamera: true });
    current.provider = makeProvider(null, () => anaTable(shown));
    if (blockGroup) blockGroup.visible = false;
    refreshCreateStatus(); updateUI(); updateRemoveUI(); updateHistoryBtns();
  }
  const removeBox = $('removeBox'), removeModeBtn = $('removeModeBtn'), removeInfo = $('removeInfo');
  function updateRemoveUI() {
    const on = state.mode === 'create' && !!custom.tiled;
    removeBox.hidden = !on; if (!on) custom.removeMode = false;
    if (!on) { removeModeBtn.textContent = T('パネルを外す：オフ', 'Take out panels: off'); removeModeBtn.classList.remove('active'); return; }
    const nR = custom.removed.length, nS = custom.tiled.length - nR;
    removeModeBtn.textContent = custom.removeMode ? T('パネルを外す：オン', 'Take out panels: on') : T('パネルを外す：オフ', 'Take out panels: off');
    removeModeBtn.classList.toggle('active', custom.removeMode); removeModeBtn.setAttribute('aria-pressed', String(custom.removeMode));
    removeInfo.textContent = nR ? T(`外したパネル：${nR}枚（残り${nS}枚）`, `Panels taken out: ${nR} (${nS} left)`) : ''; removeInfo.hidden = !nR;
  }
  function takeOutPanel(hit) {
    if (!A || !A.order || hit.faceIndex == null) return;
    const n = Math.floor(hit.faceIndex * 3 / A.NV), pi = A.order[n], part = pi != null ? A.parts[pi] : null;
    if (!part) return;
    const shown = shownParts(); if (shown.length <= 1) return;
    const zLow = ps => Math.min(...ps.map(q => Math.min(...FH.partCells(q).map(c => c[2]))));
    const rest = shown.filter(q => q !== part);
    if (zLow(rest) > zLow(custom.tiled)) {     // the form would float: the panels left would be analysed as if they stood on the ground
      removeInfo.hidden = false; removeInfo.textContent = T('地面に接しているパネルをすべて外すことはできません（残りの形が宙に浮いてしまうため）。', 'You cannot take out every panel that touches the ground (the rest would float in the air).');
      return;
    }
    stopShake(); stopBatch();
    custom.removed.push(pkey(part)); custom.retake = [];
    showTiled(); updateSaveBtn();
  }
  removeModeBtn.addEventListener('click', () => { custom.removeMode = !custom.removeMode; updateRemoveUI(); });

  function customChanged(keepTiles) {
    if (!keepTiles) { custom.tiled = null; custom.removed = []; custom.retake = []; custom.removeMode = false; } stopBatch();
    clearAssembly(); renderBlocks(); blockGroup.visible = !custom.tiled; state.buildStep = 0;
    current = { title: custom.name || T('オリジナル形状', 'Custom form'), parts: null, provider: null };
    updateSaveBtn(); refreshCreateStatus(); updateUI(); scheduleCheck(); updateRemoveUI(); if (!custom.tiled) keepInView();
  }

  function pickBlock(e) {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const targets = (blockGroup && blockGroup.visible ? blockGroup.children : []).concat([planeGround]);
    let hits = raycaster.intersectObjects(targets, false);
    if (state.sectionCut) hits = hits.filter(h => clipPlane.distanceToPoint(h.point) >= -1e-4);
    if (!hits.length) return null;
    const h = hits[0];
    if (h.object === planeGround) {
      const bi = custom.pendingNew || !custom.bodies.length ? -1 : custom.active;
      const off = bi >= 0 ? custom.bodies[bi].off : [0, 0, 0];
      const px = h.point.x - groupShift[0], pz = h.point.z - groupShift[1];
      const x = Math.floor((px * 1000 - off[0] * state.panel.t) / state.panel.a), y = Math.floor((-pz * 1000 - off[1] * state.panel.t) / state.panel.a);
      return { body: bi, add: [x, y, 0], normal: [0, 0, 1], remove: null };
    }
    const { body, cell } = h.object.userData, n = h.face.normal;
    const dn = [Math.round(n.x), Math.round(-n.z), Math.round(n.y)];
    return { body: custom.pendingNew ? -1 : body, hitBody: body, add: [cell[0] + dn[0], cell[1] + dn[1], cell[2] + dn[2]], normal: dn, remove: cell };
  }
  // hover preview: the ghost lights blue/red according to whether the shape AFTER placing could be panelled
  const ghostEdgeMat = new THREE.LineBasicMaterial({ color: 0x5f6b80, transparent: true, opacity: 0.6, depthWrite: false });
  const ghostMats = { ok: new THREE.MeshBasicMaterial({ color: 0x4f86e8, transparent: true, opacity: 0.45, depthWrite: false }),
    ng: new THREE.MeshBasicMaterial({ color: 0xeb4721, transparent: true, opacity: 0.45, depthWrite: false }),
    remove: new THREE.MeshBasicMaterial({ color: 0xeb4721, transparent: true, opacity: 0.55, depthWrite: false }),
    overlap: new THREE.MeshBasicMaterial({ color: 0xf2c230, transparent: true, opacity: 0.5, depthWrite: false }),
    checking: ghostMat, unknown: ghostMat };
  // the shape after the click: blue = exact layout, yellow = one shell only with overlapping corners, red = impossible
  let hoverCtx = null;
  // the cells a click fills. Nothing goes below the ground: beside a block the module stands on the ground whole instead of losing its lowest
  // level; under a floating block it must fit whole into the gap
  function cellsToAdd(pk) {
    const cells = brushCells(pk.add, pk.normal), low = Math.min(...cells.map(c => c[2]));
    if (low >= 0) return cells;
    return pk.normal && pk.normal[2] < 0 ? [] : cells.map(c => [c[0], c[1], c[2] - low]);
  }
  function hoverPlan(pk) {
    const cells = cellsToAdd(pk);
    const after = new Set(pk.body >= 0 ? custom.bodies[pk.body].cubes : []); cells.forEach(c => after.add(k3(c)));
    return { cells, after: hoverStatus(after) };
  }
  function planStatus(plan) {
    const c = checkCache.get(plan.after.key);
    return !c || c.relaxPending ? 'checking' : c.status;
  }
  function pumpHover(plan) {
    if (hoverCtx !== plan) return;
    const st = planStatus(plan);
    if (ghostMesh) { const m = ghostMats[st] || ghostMat; ghostMesh.children.forEach(c => { if (c.isMesh) c.material = m; }); }
    if (st !== 'checking') return;
    const c = checkCache.get(plan.after.key);
    requestHover(plan.after.key, keyCubes(plan.after.key), () => pumpHover(plan), !!(c && c.relaxPending));
  }
  const hoverPool = makeWorkerPool();
  let hoverTimer = null, hoverBusy = false, altHeld = false, lastHoverEv = null;
  function hoverStatus(cubesSet) {
    const key = [...cubesSet].sort().join(';');
    const c = checkCache.get(key); if (c) return { key, status: c.status };
    const quick = FH.tilingProblem(keyCubes(key));
    if (quick.error) { checkCache.set(key, { status: 'ng', reason: quick.error }); return { key, status: 'ng' }; }
    return { key, status: 'checking' };
  }
  function requestHover(key, cubes, done, relax) {
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(async () => {
      if (hoverBusy) hoverPool.cancel();
      hoverBusy = true;
      try {
        const r = await hoverPool.call({ type: 'tile', cubes, timeLimit: relax ? 15 : 10, relax: !!relax });
        checkCache.set(key, relax ? relaxEntry(r) : exactEntry(r));
        if (done) done();
      } catch (e) { /* cancelled by a newer hover */ }
      finally { hoverBusy = false; }
    }, 90);
  }
  // the placement preview is drawn as one box (the brush is always a box): separate cubes stacked their see-through faces
  // into dark patches; anything else is drawn as its outer faces only
  function addGhostCells(cells, off, mat) {
    if (!cells.length) return;
    const mn = [0, 1, 2].map(k => Math.min(...cells.map(c => c[k]))), mx = [0, 1, 2].map(k => Math.max(...cells.map(c => c[k])));
    const ex = [0, 1, 2].map(k => mx[k] - mn[k] + 1), set = new Set(cells.map(k3)), s = state.panel.a / 1000;
    let g;
    if (ex[0] * ex[1] * ex[2] === set.size) g = new THREE.BoxGeometry(ex[0] * s, ex[2] * s, ex[1] * s);
    else {
      const pos = [], c0 = cubeToDisp(mn, off);
      for (const c of cells) for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
        const nb = c.slice(); nb[ax] += sg; if (set.has(k3(nb))) continue;
        const p = cubeToDisp(c, off).map((v, i) => v - c0[i]), d = [0, 0, 0], u = [0, 0, 0], w = [0, 0, 0];
        // display axes: x -> x, y(cell) -> -z, z(cell) -> y
        const DA = [[1, 0, 0], [0, 0, -1], [0, 1, 0]], a1 = (ax + 1) % 3, a2 = (ax + 2) % 3;
        for (let i = 0; i < 3; i++) { d[i] = DA[ax][i] * sg * s / 2; u[i] = DA[a1][i] * s / 2; w[i] = DA[a2][i] * s / 2; }
        const q = (su, sw) => [0, 1, 2].map(i => p[i] + d[i] + su * u[i] + sw * w[i]);
        const A = q(-1, -1), B = q(1, -1), C = q(1, 1), D = q(-1, 1);
        if (sg > 0) pos.push(...A, ...B, ...C, ...A, ...C, ...D); else pos.push(...A, ...C, ...B, ...A, ...D, ...C);   // face outwards
      }
      g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const m = new THREE.Mesh(g, mat); m.position.set(...c0); m.userData.ownGeo = true; m.renderOrder = 5; ghostMesh.add(m); return;
    }
    const m = new THREE.Mesh(g, mat), p0 = cubeToDisp(mn, off), p1 = cubeToDisp(mx, off);
    m.position.set((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2); m.userData.ownGeo = true; m.renderOrder = 5;
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), ghostEdgeMat));
    ghostMesh.add(m);
  }
  function clearGhost() {
    ghostMesh.traverse(o => { if (o !== ghostMesh && o.geometry && (o.userData.ownGeo || o.isLineSegments)) o.geometry.dispose(); });
    ghostMesh.clear();
  }
  function updateGhost(e) {
    if (mv) return;                                                      // the module being moved is drawn by drawMoving
    if (state.mode !== 'create' || custom.tiled) { canvas.classList.remove('can-grab'); if (ghostMesh) ghostMesh.visible = false; return; }
    const pk = pickBlock(e);
    if (!ghostMesh) { ghostMesh = new THREE.Group(); assemblyGroup.add(ghostMesh); }
    clearGhost(); if (state.hand) canvas.classList.toggle('can-grab', !!(pk && pk.remove)); if (!pk) return;
    if (state.hand && !altHeld && !e.altKey) return;
    if (altHeld || e.altKey || touchRemove) {
      if (!pk.remove) return;
      const b = custom.bodies[pk.hitBody], off = b.off;
      const remCells = removeCells(pk, b);
      if (!remCells.length) return;
      addGhostCells(remCells, off, ghostMats.remove);
      ghostMesh.visible = true;
      return;
    }
    const off = pk.body >= 0 ? custom.bodies[pk.body].off : pk.hitBody != null ? custom.bodies[pk.hitBody].off : [0, 0, 0];
    const plan = hoverPlan(pk), sameSpot = hoverCtx && hoverCtx.after.key === plan.after.key;
    if (!sameSpot) hoverCtx = plan;
    const mat = ghostMats[planStatus(hoverCtx)];
    addGhostCells(plan.cells, off, mat);
    ghostMesh.visible = true;
    if (!sameSpot) pumpHover(hoverCtx);
  }
  function placeAt(e, remove) {
    if (custom.tiled && DESIGN && remove && touchRemove && !custom.removeMode) customChanged();      // "Remove" is on: back to blocks and take it out in one tap
    if (custom.tiled) {
      if (remove || !A || !A.mesh) return;
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      let hits = raycaster.intersectObject(A.mesh, false);
      if (state.sectionCut) hits = hits.filter(h => clipPlane.distanceToPoint(h.point) >= -1e-4);   // only what is visible in the section view
      if (!hits.length) return;
      if (custom.removeMode) { takeOutPanel(hits[0]); return; }
      custom.tiled = null; customChanged(); refreshCreateStatus(T('ブロック表示に戻しました。形を直したら、もう一度「パネルを割り付ける」を押してください（変えていない塊はそのまま使います）。', 'Back to blocks. After editing, press “Lay out panels” again (shells you did not change are reused).')); return;
    }
    if (state.hand && !remove) return;
    const pk = pickBlock(e); if (!pk) return;
    if (remove) {
      if (!pk.remove) return;
      const b = custom.bodies[pk.hitBody];
      const toDel = removeCells(pk, b);
      if (!toDel.length) return;
      pushHistory();
      for (const c of toDel) b.cubes.delete(k3(c));
      b.base = null; custom.active = pk.hitBody;
    } else {
      const cells = cellsToAdd(pk);
      if (!cells.length) { refreshCreateStatus(T('地面より下には置けません。', 'Blocks cannot go below the ground.')); return; }
      if (pk.body >= 0 && cells.every(c => custom.bodies[pk.body].cubes.has(k3(c)))) return;
      pushHistory();
      let bi = pk.body;
      if (bi < 0) {
        const off = pk.hitBody != null ? custom.bodies[pk.hitBody].off.slice() : [0, 0, 0];
        custom.bodies.push({ cubes: new Set(), off, locked: false, base: null }); bi = custom.bodies.length - 1; custom.pendingNew = false;
      }
      const b = custom.bodies[bi];
      if (DESIGN) b.mods = modsOf(b).concat([cells.map(k3).filter(k => !b.cubes.has(k))]);      // what one tap puts down is one module
      for (const c of cells) b.cubes.add(k3(c));
      b.base = null; custom.active = bi;
    }
    custom.bodies = custom.bodies.filter(b => b.cubes.size); if (custom.active >= custom.bodies.length) custom.active = Math.max(0, custom.bodies.length - 1);
    customChanged();
  }

  // ------------------------------------------------------------------ modules (design edition): press and hold one, drag it anywhere
  // A module is what one tap put down. Forms made before modules were recorded are split into 3x3x3 blocks, slabs, bars and
  // single cells, largest first. b.mods is never changed in place, so the undo history can share it.
  function splitModules(keys) {
    const left = new Set(keys), out = [], cells = keys.map(k => k.split(',').map(Number)).sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
    for (const [X, Y, Z] of [[3, 3, 3], [3, 3, 1], [3, 1, 3], [1, 3, 3], [3, 1, 1], [1, 3, 1], [1, 1, 3], [1, 1, 1]]) for (const c of cells) {
      if (!left.has(k3(c))) continue;
      const box = []; for (let x = 0; x < X; x++) for (let y = 0; y < Y; y++) for (let z = 0; z < Z; z++) box.push(k3([c[0] + x, c[1] + y, c[2] + z]));
      if (box.every(k => left.has(k))) { box.forEach(k => left.delete(k)); out.push(box); }
    }
    return out;
  }
  function modsOf(b) {
    const seen = new Set(), m = (b.mods || []).map(a => a.filter(k => b.cubes.has(k) && !seen.has(k) && seen.add(k))).filter(a => a.length);
    const rest = [...b.cubes].filter(k => !seen.has(k));
    return b.mods = rest.length ? m.concat(splitModules(rest)) : m;
  }
  const tapTol = e => DESIGN && e.pointerType === 'touch' ? 10 : 6;      // px a pointer may wander and still count as a tap
  const HOLD_MS = 380;
  var hold = null;                                                       // the press being watched: { at, t: time of the touch itself }
  var mv = null, holdTimer = null;                                       // mv: the module being moved
  const moveMat = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.78 });
  const moveMats = { ok: moveMat(0x6f9cf0), ng: moveMat(0xf0694c), overlap: moveMat(0xf4cd4e), checking: moveMat(0xd8c3a5), unknown: moveMat(0xc4bfcb) };
  function armHold(e) {
    clearTimeout(holdTimer); hold = null;
    if (!DESIGN || state.mode !== 'create' || e.button !== 0 || e.shiftKey || e.altKey || custom.removeMode) return;
    const at = { x: e.clientX, y: e.clientY, pid: e.pointerId };
    hold = { at, t: e.timeStamp };
    holdTimer = setTimeout(() => { hold = null; if (isDragging && !dragMoved && !multiTouch) startMove(at); }, HOLD_MS);
  }
  // On a busy device the timer comes late, after the finger has already moved on: go by the times of the touches themselves
  function lateHold(e) {
    if (!hold || mv || dragMoved || multiTouch || e.pointerId !== hold.at.pid || e.timeStamp - hold.t < HOLD_MS) return;
    clearTimeout(holdTimer); const at = hold.at; hold = null; startMove(at);
  }
  // No block chosen (state.hand): a trackpad cannot always press and keep still. With three-finger drag the button goes down only once the
  // fingers are already moving, and with tap to click it is up again at once. So a drag that starts on a block moves it without waiting, and
  // a click (tap) lifts it: it then follows the pointer with no button down (mv.carry) until the next click puts it down.
  const quickMove = e => state.hand && !custom.tiled && e.pointerType !== 'touch';
  function carryMove() { mv.carry = true; mv.pid = null; showMoveHint(true); }
  function regrab() {                                                    // the view has changed under a module being moved: back under the pointer
    const m = mv; m.stale = false; assemblyGroup.updateMatrixWorld(true); camera.updateMatrixWorld(true);
    const w = moduleFoot(m.target.lo, custom.bodies[m.target.bi].off).applyMatrix4(assemblyGroup.matrixWorld), g = w.clone().add(m.grab).project(camera), r = canvas.getBoundingClientRect(); w.project(camera);
    m.dx = (w.x - g.x) / 2 * r.width; m.dy = (g.y - w.y) / 2 * r.height; m.moved = true;
  }
  function startMove(at) {
    if (!blockGroup) return;
    const vis = blockGroup.visible; blockGroup.visible = true;           // after the layout the blocks are still there, hidden
    const pk = pickBlock({ clientX: at.x, clientY: at.y }); blockGroup.visible = vis;
    if (!pk || !pk.remove) return;
    const bi = pk.hitBody, b = custom.bodies[bi], mods = modsOf(b), key = k3(pk.remove), mi = mods.findIndex(m => m.includes(key));
    if (mi < 0) return;
    stopShake(); stopBuildPlay();
    const cells = mods[mi].map(k => k.split(',').map(Number)), lo = [0, 1, 2].map(k => Math.min(...cells.map(c => c[k]))), dim = [0, 1, 2].map(k => Math.max(...cells.map(c => c[k])) - lo[k] + 1);
    const inMod = new Set(mods[mi]);
    mv = { pid: at.pid, bi, b, all: b.cubes, mods, mi, rel: cells.map(c => c.map((v, k) => v - lo[k])), lo, dim, at, moved: false, target: { bi, lo },
      tiled: custom.tiled ? { tiled: custom.tiled, removed: custom.removed.slice() } : null };
    if (custom.tiled) { custom.tiled = null; custom.removed = []; clearAssembly(); }
    b.cubes = new Set([...b.cubes].filter(k => !inMod.has(k))); custom.active = bi;
    renderBlocks(); assemblyGroup.updateMatrixWorld(true);
    // the point the module stands on follows the finger, so the module stays under it
    const w = moduleFoot(lo, b.off).applyMatrix4(assemblyGroup.matrixWorld), f = w.clone().project(camera), r = canvas.getBoundingClientRect();
    mv.grab = new THREE.Vector3((at.x - r.left) / r.width * 2 - 1, 1 - (at.y - r.top) / r.height * 2, f.z).unproject(camera).sub(w);
    mv.dx = r.left + (f.x + 1) / 2 * r.width - at.x; mv.dy = r.top + (1 - f.y) / 2 * r.height - at.y;
    if (navigator.vibrate) { try { navigator.vibrate(18); } catch (e) { /* not allowed */ } }
    canvas.classList.add('moving'); showMoveHint(true); drawMoving();
  }
  function moduleFoot(lo, off) {
    const a = state.panel.a, t = state.panel.t;
    return new THREE.Vector3(((lo[0] + mv.dim[0] / 2) * a + off[0] * t) / 1000, (lo[2] * a + off[2] * t) / 1000, -((lo[1] + mv.dim[1] / 2) * a + off[1] * t) / 1000);
  }
  const movedCells = (lo, m) => m.rel.map(c => c.map((v, k) => v + lo[k]));
  function moveTo(x, y) {
    if (mv.stale) regrab();
    if (!mv.moved && Math.hypot(x - mv.at.x, y - mv.at.y) < 8) return;
    mv.moved = true;
    const t = moveTarget(x + mv.dx, y + mv.dy); if (!t || (t.bi === mv.target.bi && k3(t.lo) === k3(mv.target.lo))) return;
    mv.target = t; drawMoving();
  }
  // where the module would stand: on the ground or on top of what is under it, beside a block when its side is under the finger;
  // moved aside by a few cells, or on top, when the place is taken
  function moveTarget(x, y) {
    const pk = pickBlock({ clientX: x, clientY: y }); if (!pk) return null;
    const bi = pk.hitBody != null ? pk.hitBody : mv.bi, cubes = custom.bodies[bi].cubes, n = pk.normal, d = mv.dim;
    const lo = [0, 1, 2].map(k => n[k] > 0 ? pk.add[k] : n[k] < 0 ? pk.add[k] - d[k] + 1 : pk.add[k] - Math.floor((d[k] - 1) / 2));
    if (pk.remove && !n[2]) { const m = modsOfRest(bi).find(q => q.has(k3(pk.remove))); lo[2] = m ? m.z : pk.add[2]; }      // beside a block: level with its foot
    lo[2] = Math.max(0, lo[2]);
    for (const k of [0, 1]) if (Math.abs(lo[k] - mv.lo[k]) > 40) return null;                                          // near the horizon: far away
    const has = c => cubes.has(k3(c)), free = q => !movedCells(q, mv).some(has);
    const joined = q => q[2] === 0 || movedCells(q, mv).some(c => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(v => has([c[0] + v[0], c[1] + v[1], c[2] + v[2]])));
    for (let z = lo[2]; z < lo[2] + 40; z++) for (const [sx, sy] of MOVE_SHIFTS) { const q = [lo[0] + sx, lo[1] + sy, z]; if (free(q) && joined(q)) return { bi, lo: q }; }
    return null;
  }
  const MOVE_SHIFTS = []; for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) MOVE_SHIFTS.push([x, y]);
  MOVE_SHIFTS.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  function modsOfRest(bi) {      // the other modules of a body, each as a set with its lowest level
    const list = bi === mv.bi ? mv.mods.filter((_, i) => i !== mv.mi) : modsOf(custom.bodies[bi]);
    return list.map(m => { const q = new Set(m); q.z = Math.min(...m.map(k => +k.split(',')[2])); return q; });
  }
  function drawMoving() {
    const m = mv, t = m.target, cells = movedCells(t.lo, m), b = custom.bodies[t.bi];
    if (!ghostMesh) { ghostMesh = new THREE.Group(); assemblyGroup.add(ghostMesh); }
    clearGhost(); addGhostCells(cells, b.off, moveMats.checking); ghostMesh.visible = true;
    // blue / yellow / red as soon as the check of the form with the module in this place is done
    clearTimeout(m.timer);
    m.timer = setTimeout(() => {
      if (mv !== m || m.target !== t) return;
      const after = new Set(b.cubes); cells.forEach(c => after.add(k3(c)));
      const plan = { after: hoverStatus(after) }, key = plan.after.key;
      const tint = () => {
        if (mv !== m || m.target !== t) return;
        const st = planStatus(plan); ghostMesh.children.forEach(c => { if (c.isMesh) c.material = moveMats[st] || moveMats.checking; });
        if (st === 'checking') { const c = checkCache.get(key); requestHover(key, keyCubes(key), tint, !!(c && c.relaxPending)); }
      };
      tint();
    }, 70);
  }
  function endMove(commit) {
    const m = mv, t = m.target; mv = null; clearTimeout(m.timer); canvas.classList.remove('moving'); showMoveHint(false);
    if (ghostMesh) { clearGhost(); ghostMesh.visible = false; }
    const rest = m.b.cubes; m.b.cubes = m.all; hoverCtx = null;
    if (!commit || (t.bi === m.bi && k3(t.lo) === k3(m.lo))) {           // back where it was: nothing has changed
      if (m.tiled) { custom.tiled = m.tiled.tiled; custom.removed = m.tiled.removed; renderBlocks(); showTiled(); }
      else renderBlocks();
      return;
    }
    const to = custom.bodies[t.bi], keys = movedCells(t.lo, m).map(k3), toMods = t.bi === m.bi ? null : modsOf(to);
    pushHistory();
    m.b.cubes = new Set(rest); m.b.mods = m.mods.filter((_, i) => i !== m.mi); m.b.base = null;
    to.cubes = new Set(to.cubes); keys.forEach(k => to.cubes.add(k)); to.mods = (toMods || m.b.mods).concat([keys]); to.base = null;
    custom.active = t.bi;
    custom.bodies = custom.bodies.filter(b => b.cubes.size); custom.active = Math.max(0, custom.bodies.indexOf(to));
    customChanged();
  }
  function showMoveHint(on) {
    let h = $('moveHint'); if (!h) { h = document.createElement('div'); h.id = 'moveHint'; h.className = 'build-step-info move-hint'; h.setAttribute('role', 'status'); stageWrap.appendChild(h); }
    h.hidden = !on; if (on) h.textContent = TOUCH ? T('動かして、置きたい所で指を離す', 'Drag, then lift your finger to put it down') : mv && mv.carry ? T('動かして、置きたい所でクリック（Escで取り消し）', 'Move, then click to put it down (Esc cancels)') : T('動かして、置きたい所でボタンを離す（Escで取り消し）', 'Drag, then release to put it down (Esc cancels)');
  }

  const reason = k => (T(REASONS, REASONS_EN)[k] || k);
  const REASONS_EN = {
    nonmanifold: 'Some blocks touch only along an edge or at a corner. Make them meet face to face.',
    disconnected: 'The blocks form separate disconnected pieces. Connect them face to face.',
    area: 'A shell has a surface area that is not a multiple of 3 cells. Add or remove blocks (3×3×3 blocks make this easier).',
    infeasible: 'No layout of these panels can close this shape as one shell, even allowing panel corners to overlap (every possible layout is searched).',
    timeout: 'The layout search did not finish in time. Try a smaller form or try again.',
    error: 'The layout search hit an error.',
  };
  const REASONS = {
    nonmanifold: 'ブロックどうしが「辺」や「点」だけで接している所があります。面どうしで接するように直してください。',
    disconnected: 'ブロックが複数の離れた塊に分かれています。面どうしでつなげてください。',
    area: '表面のマス数が3の倍数ではない塊があります。ブロックを足すか減らしてください（3×3×3マスのブロックを使うと揃いやすくなります）。',
    infeasible: 'この形は、パネルの角の重なりを許しても、1つの閉じた殻としては組めません（考えられる並べ方をすべて調べています）。',
    timeout: '割り付けの計算が時間内に終わりませんでした。形を小さくするか、もう一度試してください。',
    error: '割り付けの計算でエラーが起きました。',
  };
  // Layouts with overlaps: among the equally strong layouts, the one that needs the fewest new panel types, provided the
  // finished shell sags no more under its own weight than with the first layout. null = the form was changed meanwhile.
  const fewCache = new Map();
  async function fewestTypesFor(b, sp, partsPer, stamp) {
    if (!FH.cutPlan(joinBase(b, sp, partsPer))) return partsPer;
    const key = custom.floors + '|' + cubesKey(b) + '|' + panelKey(); if (fewCache.has(key)) return fewCache.get(key);
    refreshCreateStatus(T('パネルが重なる所があります。新しいパネルの種類がいちばん少なくなる並べ方と削り方を探しています…', 'Some panels overlap. Searching for the layout and cuts that need the fewest new panel types…'));
    const pools = []; let pick = partsPer;
    try {
      const cubes = [...b.cubes].map(s => s.split(',').map(Number)), relaxed = sp.units.map(u => { const c = checkCache.get(u.key); return !!(c && c.status === 'overlap'); });
      const r = await tilePool.call({ type: 'fewest', cubes, floors: custom.floors, partsPer, relaxed, budget: (PHONE ? 3000 : 4500) * (custom.floors > 2 ? 1.6 : 1) });
      if (stamp !== bodiesStamp()) return null;
      // a layout that can be put together panel by panel comes first; one that cannot is used only when none can
      const buildable = r.cands.map(c => FHO.constructionOrder(joinBase(b, sp, c.partsPer), metric).complete);
      const some = buildable.some(x => x), cands = r.cands.filter((c, i) => i === 0 || buildable[i] || !some).slice(0, PHONE ? 3 : 5), base0 = buildable[0] || !some;
      if (cands.length > 1) {
        refreshCreateStatus(T(`候補の並べ方（${cands.length}通り）が、自重で同じくらい安定するかを確かめています…`, `Checking that the ${cands.length} candidate layouts are equally stable under self-weight…`));
        const nW = Math.min(cands.length, PHONE ? 2 : Math.max(2, Math.min(5, (navigator.hardwareConcurrency || 4) - 1)));
        for (let i = 0; i < nW; i++) pools.push(makeWorkerPool());
        const sag = new Array(cands.length).fill(Infinity); let next = 0;
        await Promise.all(pools.map(async pool => { while (next < cands.length) { const i = next++; const q = await pool.call({ type: 'settle', parts: joinBase(b, sp, cands[i].partsPer), panel: [state.panel.a, state.panel.t] }); sag[i] = q.mm; } }));
        if (stamp !== bodiesStamp()) return null;
        // a layout whose cuts would leave a loose piece is only used when there is no other; the sag may not grow past what the first layout has (or 5 mm)
        const L0 = Math.min(...cands.map(c => c.loose || 0)), okL = cands.map((c, i) => i).filter(i => (cands[i].loose || 0) === L0), ref = okL.includes(0) ? sag[0] : Math.min(...okL.map(i => sag[i]));
        const lim = Math.max(5, ref * 1.1), best = okL.filter(i => i === 0 || sag[i] <= lim).sort((x, y) => (base0 ? 0 : (x === 0) - (y === 0)) || cands[x].thin - cands[y].thin || cands[x].n - cands[y].n || Math.round(sag[x]) - Math.round(sag[y]) || cands[x].score - cands[y].score)[0];
        pick = cands[best].partsPer;
      }
      fewCache.set(key, pick);
    } catch (e) { console.warn('fewest types', e); if (stamp !== bodiesStamp()) return null; }
    finally { pools.forEach(p => p.cancel()); }
    return pick;
  }
  const optCache = new Map();   // cubes key -> structurally optimised layout
  let tileBusy = false;
  const bodiesStamp = () => custom.floors + '#' + JSON.stringify(custom.bodies.map(b => [...b.cubes].sort()));
  async function runTiling() {
    const bodies = custom.bodies.filter(b => b.cubes.size); if (!bodies.length) return;
    tileBtn.disabled = true; tileBusy = true; tileBtnText.textContent = T('割り付け中…', 'Laying out…'); refreshCreateStatus(T('パネルの並べ方を探しています…', 'Searching for a panel layout…'));
    const stamp = bodiesStamp();
    try {
      for (let i = 0; i < bodies.length; i++) {
        // every shell gets the structurally best layout (walls standing upright, roofs resting on walls at both ends),
        // not just the first layout that closes; a body divided into storeys is laid out storey by storey
        const b = bodies[i]; if (b.base && b.optimized) continue;
        const sp = bodySplit(b), multi = sp.units.length > 1, partsPer = [], kinds = {}; let allOpt = true;
        for (let j = 0; j < sp.units.length; j++) {
          const u = sp.units[j];
          const whoJ = (bodies.length > 1 ? `${i + 1}個目の塊` + (multi ? 'の' : '') : '') + (multi ? `${u.s + 1}階${sp.units.filter(x => x.s === u.s).length > 1 ? '（' + (sp.units.filter(x => x.s === u.s).indexOf(u) + 1) + '）' : ''}` : '');
          const whoE = [bodies.length > 1 ? `shell ${i + 1}` : '', multi ? `storey ${u.s + 1}` : ''].filter(Boolean).join(', ');
          const fail = rk => { refreshCreateStatus(T((whoJ ? whoJ + 'を' : '') + '割り付けできませんでした：', 'Could not lay out ' + (whoE ? whoE + ': ' : 'the panels: ')) + reason(rk)); custom.active = custom.bodies.indexOf(b); renderBlocks(); };
          const cached = checkCache.get(u.key), okey = u.key + '|opt';
          const done = optCache.get(okey);
          if (done) { partsPer.push(done.parts); Object.entries(done.kinds || {}).forEach(([k, n]) => { kinds[k] = (kinds[k] || 0) + n; }); continue; }
          if (cached && cached.status === 'ng' && !cached.relaxPending) { fail(cached.reason); return; }
          if (checkRunning) { tilePool.cancel(); checkRunning = false; checkSeq++; }
          const nAll = bodies.length > 1 || multi;
          refreshCreateStatus(T(`パネルの並べ方を探しています…` + (nAll ? `（${whoJ}）` : ''), `Searching for a panel layout…` + (nAll ? ` (${whoE})` : '')));
          const cubes = u.cubes;
          const knownOverlap = cached && (cached.status === 'overlap' || cached.relaxPending);
          let r = knownOverlap ? { ok: false, reason: 'infeasible' } : await tilePool.call({ type: 'tile', cubes, timeLimit: 40, optimize: true });
          if (stamp !== bodiesStamp()) return;
          let entry = exactEntry(r);
          if (entry.relaxPending) {
            refreshCreateStatus(T('隙間なくは組めないため、パネルの重なりが最も少なく、構造的に最も良い並べ方を探しています…', 'No exact layout exists; searching for the strongest layout with the fewest overlaps…'));
            r = await tilePool.call({ type: 'tile', cubes, timeLimit: 60, relax: true, optimize: true });
            if (stamp !== bodiesStamp()) return;
            entry = relaxEntry(r);
          }
          if (!r.ok && r.reason === 'timeout' && cached && cached.parts) r = { ok: true, parts: cached.parts };   // keep the layout found by the check
          else checkCache.set(u.key, entry);
          if (r.ok && r.optimized) optCache.set(okey, { parts: r.parts, kinds: r.kinds });
          if (!(r.ok && r.optimized)) allOpt = false;
          Object.entries(r.kinds || {}).forEach(([k, n]) => { kinds[k] = (kinds[k] || 0) + n; });
          if (!r.ok) { fail(r.reason); return; }
          partsPer.push(r.parts);
        }
        const chosen = await fewestTypesFor(b, sp, partsPer, stamp); if (!chosen) return;
        b.base = joinBase(b, sp, chosen); b.baseKey = custom.floors + '|' + cubesKey(b); b.optimized = allOpt; b.kinds = kinds;
      }
      const res = FH.resolveOffsets(bodies.map(b => ({ parts: b.base, off: b.off })), bodies.map(b => b.locked));
      if (!res.ok) { refreshCreateStatus(T('塊どうしが重なってしまい、ずらしても解消できませんでした。塊の位置を少し離してください。', 'The shells overlap and shifting them did not fix it. Move them a little further apart.')); return; }
      bodies.forEach((b, i) => { b.off = res.offs[i]; });
      const parts = [];
      // part offset = body offset + storey lift; [13] = 1 marks a panel that is the ceiling below and the floor above
      bodies.forEach((b, bi) => b.base.forEach(p => { const q = [...p.slice(0, 6), p[6] + b.off[0], p[7] + b.off[1], p[8] + b.off[2], bi, (p[10] || 0) + b.off[0], (p[11] || 0) + b.off[1], (p[12] || 0) + b.off[2]]; if (p[13] === 1) q.push(1); parts.push(q); }));
      // overlaps between different shells are refused; overlapping corners inside one shell are shown instead
      const ov = FH.realOverlap(parts, metric) - bodies.reduce((s, b, bi) => s + FH.realOverlap(parts.filter(p => p[9] === bi), metric), 0);
      if (ov > 1) { refreshCreateStatus(T(`塊どうしのパネルが実寸で重なってしまいます（約${(ov / 1e6).toFixed(3)}リットル）。塊の位置を少し離してください。`, `Panels of different shells overlap at full size (about ${(ov / 1e6).toFixed(3)} litres). Move the shells a little further apart.`)); return; }
      custom.tiled = parts; custom.bodies = bodies; custom.removed = []; custom.retake = []; custom.removeMode = false;
      showTiled(); renderBlocks(); blockGroup.visible = false;
    } catch (err) { refreshCreateStatus(T('割り付けを実行できませんでした：', 'Could not run the layout: ') + engineError(err)); }
    finally { tileBtn.disabled = false; tileBusy = false; tileBtnText.textContent = T('パネルを割り付ける', 'Lay out panels'); updateTileBtn(); }
  }

  function seedOverlapCache(b) {
    if (!b || !b.base || !b.cubes.size) return;
    const key = cubesKey(b);
    if (checkCache.has(key)) return;
    const own = new Map(), ov = [];
    b.base.forEach((p, pi) => {
      for (const c of FH.partCells(p)) {
        const k = c.join(','), q = own.get(k);
        if (q === undefined) own.set(k, pi);
        else if (q !== pi && q !== -1) { ov.push(c); own.set(k, -1); }
      }
    });
    if (ov.length) checkCache.set(key, { status: 'overlap', parts: b.base, overlaps: ov });
  }
  function openEditor(src) {
    // src: {name, parts, bodies?, id}
    custom.id = src.id; custom.owner = src.owner || null; custom.name = src.name || ''; custom.history = []; custom.future = []; custom.pendingNew = false; custom.active = 0;
    custom.floors = src.floors > 1 ? src.floors : (src.parts || []).some(p => p[13] === 1) ? 2 : 1;
    const removedParts = Array.isArray(src.removedParts) ? src.removedParts : [];
    if (src.parts && removedParts.length) src = Object.assign({}, src, { parts: src.parts.concat(removedParts) });   // the full layout; the taken-out panels are hidden again below
    if (src.bodies && src.bodies.length) {
      custom.bodies = src.bodies.map(b => ({ cubes: new Set(b.cubes.map(k3)), off: b.off.slice(), locked: b.locked !== false, base: null, mods: DESIGN && Array.isArray(b.mods) ? b.mods.map(m => String(m).split(';')) : null }));
      if (src.parts) { const pb = FH.partsToBodies(src.parts); if (pb.length === custom.bodies.length) pb.forEach((b, i) => { custom.bodies[i].base = b.parts; custom.bodies[i].off = b.off; }); }
    } else if (src.parts) {
      custom.bodies = FH.partsToBodies(src.parts).map(b => ({ cubes: new Set(b.cubes.map(k3)), off: b.off, locked: true, base: b.parts }));
    } else custom.bodies = [];
    const low = Math.min(0, ...custom.bodies.flatMap(b => [...b.cubes].map(k => +k.split(',')[2])));
    if (low < 0) {                 // a form stored partly below the ground is lifted onto it
      const up = p => { const q = p.slice(); q[8] -= 6 * low; return q; }, upKey = k => { const c = k.split(',').map(Number); c[2] -= low; return k3(c); };
      return openEditor(Object.assign({}, src, { parts: src.parts && src.parts.slice(0, src.parts.length - removedParts.length).map(up), removedParts: removedParts.map(up),
        bodies: src.bodies && src.bodies.map(b => Object.assign({}, b, { cubes: b.cubes.map(c => [c[0], c[1], c[2] - low]), mods: Array.isArray(b.mods) ? b.mods.map(m => String(m).split(';').map(upKey).join(';')) : b.mods })) }));
    }
    custom.bodies.forEach(b => { if (b.base) b.baseKey = custom.floors + '|' + cubesKey(b); });
    custom.bodies.forEach(seedOverlapCache);
    custom.tiled = src.parts && custom.bodies.every(b => b.base) ? src.parts.slice() : null;
    custom.removed = custom.tiled ? removedParts.map(pkey) : []; custom.retake = []; custom.removeMode = false;
    enterCreate(true); updateHistoryBtns();
  }

  let groupShift = [0, 0];
  function centerCreateGroup() {
    if (custom.bodies.length) {
      const all = custom.bodies.flatMap(b => [...b.cubes].map(s => cubeToDisp(s.split(',').map(Number), b.off)));
      const cx = all.reduce((s, p) => s + p[0], 0) / all.length, cz = all.reduce((s, p) => s + p[2], 0) / all.length;
      assemblyGroup.position.set(-cx, 0, -cz); groupShift = [-cx, -cz];
    } else { assemblyGroup.position.set(0, 0, 0); groupShift = [0, 0]; }
    placeGround();
  }
  function enterCreate(fromEditor) {
    state.mode = 'create'; stopShake(); stopBuildPlay(); hideRename(); resetConfirmDelete();
    modeCreateBtn.classList.add('active'); modeCreateBtn.setAttribute('aria-selected', 'true');
    modeGalleryBtn.classList.remove('active'); modeGalleryBtn.setAttribute('aria-selected', 'false');
    galleryList.style.display = 'none'; createPanelBody.classList.add('visible'); stageWrap.classList.add('create-active');
    importFormBtn.hidden = true;
    leftPanelTitle.textContent = custom.id ? T('形を編集', 'Edit form') : T('自分でつくる', 'Build your own'); leftPanelBadge.hidden = true;
    stageHint.textContent = T('クリックで積む · 右クリック／Alt＋クリックで取る · 右ドラッグで回転 · Shift＋右ドラッグで移動 · ホイールで拡大', 'Click to add · right-click / Alt+click to remove · Right-drag to orbit · Shift+right-drag to pan · wheel to zoom');
    if (!fromEditor && !custom.bodies.length && !custom.history.length) custom.name = '';   // start from an empty ground
    formNameInput.value = custom.name || ''; updateHistoryBtns();
    let ext = [4.8, 3.0, 4.8];
    if (custom.bodies.length) {
      const all = custom.bodies.flatMap(b => [...b.cubes].map(s => s.split(',').map(Number)));
      const lo = [0, 1, 2].map(k => Math.min(...all.map(c => c[k]))), hi = [0, 1, 2].map(k => Math.max(...all.map(c => c[k])) + 1);
      ext = [(hi[0] - lo[0]) * state.panel.a / 1000, (hi[2]) * state.panel.a / 1000, (hi[1] - lo[1]) * state.panel.a / 1000];
    }
    frame(ext);
    centerCreateGroup();
    const tiled = custom.tiled;
    customChanged(true);
    if (tiled) showTiled();
    updateSaveBtn(); updateBrushLabels(); updateRemoveUI();
  }
  function enterGallery() {
    state.mode = 'gallery'; stopShake(); stopBuildPlay(); resetConfirmDelete();
    modeGalleryBtn.classList.add('active'); modeGalleryBtn.setAttribute('aria-selected', 'true');
    modeCreateBtn.classList.remove('active'); modeCreateBtn.setAttribute('aria-selected', 'false');
    galleryList.style.display = 'flex'; createPanelBody.classList.remove('visible'); stageWrap.classList.remove('create-active');
    importFormBtn.hidden = false;
    leftPanelTitle.textContent = T('形のギャラリー', 'Form gallery');
    stageHint.textContent = T('右ドラッグで回転 · Shift＋右ドラッグで移動 · ホイールで拡大', 'Right-drag to orbit · Shift+right-drag to pan · wheel to zoom');
    if (blockGroup) { assemblyGroup.remove(blockGroup); blockGroup = null; }
    if (ghostMesh) ghostMesh.visible = false;
    assemblyGroup.position.set(0, 0, 0); groupShift = [0, 0];
    buildGallery(); selectForm(state.sel);
  }

  function updateBrushLabels() {
    $('brushLabel').textContent = T('積むブロック', 'Block to stack');
    document.querySelector('[data-brush-label="3"]').textContent = T('3×3×3マス', '3×3×3 cube');
    document.querySelector('[data-brush-label="slab"]').textContent = T('3×3×1マスの板', '3×3×1 slab');
    document.querySelector('[data-brush-label="1"]').textContent = T('1マス', 'Single cell');
    document.querySelector('[data-brush-label="bar"]').textContent = T('3×1×1マスの棒', '3×1×1 bar');
    if (DESIGN) [['3', '3×3×3'], ['slab', '3×3×1'], ['bar', '3×1×1']].forEach(([k, size]) => { document.querySelector(`[data-brush-label="${k}"]`).textContent = size; });      // F.I.T: the size only
  }
  function updateSaveBtn() {
    const ex = custom.id ? Store.get(custom.owner, custom.id) : null;
    if (!ex) { custom.id = null; custom.owner = null; }
    saveFormBtn.textContent = custom.id ? T('上書き保存', 'Save changes') : T('保存する', 'Save');
    saveFormBtn.disabled = !custom.tiled;
    saveFormBtn.title = custom.tiled ? '' : T('先にパネルを割り付けてください', 'Lay out the panels first');
  }
  async function saveCurrent() {
    if (!custom.tiled) return;
    const name = formNameInput.value.trim() || T('名前のない形', 'Untitled form');
    custom.name = name;
    const data = {
      name, parts: shownParts(), panel: [state.panel.a, state.panel.t],
      bodies: custom.bodies.map(b => ({ cubes: [...b.cubes].map(s => s.split(',').map(Number)), off: b.off, locked: true, ...(DESIGN ? { mods: modsOf(b).map(m => m.join(';')) } : {}) })),
    };
    if (custom.bodies.every(b => b.optimized)) data.layoutOpt = LAYOUT_V;
    if (custom.floors > 1 && maxTiers() > 1) data.floors = Math.min(custom.floors, maxTiers());
    if (custom.removed.length) { const R = new Set(custom.removed); data.removedParts = custom.tiled.filter(p => R.has(pkey(p))); }   // taken-out panels, so “Edit form” can put them back
    { const sp = shownParts(), tb = anaTables.get(anaKeyOf(sp)); if (tb) data.analysis = { [panelKey()]: { sig: partsSig(sp), T: compactT(tb) } }; }
    const prev = custom.id ? Store.get(custom.owner, custom.id) : null;
    if (prev) data.createdAt = prev.data.createdAt;
    saveFormBtn.disabled = true; saveFormBtn.textContent = T('保存中…', 'Saving…');
    try {
      const r = await Store.save(custom.id, data, prev ? custom.owner : null);
      custom.id = r.id; custom.owner = r.owner; refreshCreateStatus(T(`「${name}」を保存しました。ギャラリーから開けます。`, `Saved “${name}”. Open it from the gallery.`));
      state.sel = { kind: 'saved', id: r.id, owner: r.owner };
    } catch (e) {
      refreshCreateStatus(T('保存できませんでした：', 'Could not save: ') + (e && e.code === 'invalid_argument' ? T('このページで形を保存できる権限がありません（閲覧のみの共有）。', 'you only have view access to this page.') : (e.message || e)));
    }
    updateSaveBtn();
  }

  // ------------------------------------------------------------------ panel size
  function panelFromInputs() {
    const L = parseFloat(panelLen.value), t = parseFloat(panelThk.value);
    const a = Math.round((L - t) / 3 * 10) / 10;
    return { a, t, L, ok: isFinite(L) && isFinite(t) && t >= 20 && t <= 400 && a > t * 1.2 && L >= 900 && L <= 6000 };
  }
  function showPanelInfo() {
    const p = panelFromInputs();
    panelShortVal.innerHTML = p.ok ? `${Math.round(p.a + p.t)}<span>mm</span>` : '—';
    panelGridVal.innerHTML = p.ok ? `${Math.round(p.a)}<span>mm</span>` : '—';
    const pre = D.precomputed.includes(Math.round(p.a) + '_' + Math.round(p.t)) && Math.round(p.a) === p.a;
    panelPopBadge.textContent = pre ? T('事前計算あり', 'Precomputed') : T('ブラウザで計算', 'Computed in browser');
    panelNote.textContent = !p.ok ? T('長辺900〜6000mm・厚み20〜400mmで、格子（＝(長辺−厚み)÷3）が厚みの1.2倍より大きくなるようにしてください。', 'Use long side 900–6000 mm and thickness 20–400 mm, with grid ((long side − thickness) ÷ 3) more than 1.2 × thickness.')
      : T('短辺は、長辺と厚みから自動で決まります（長辺＝格子×3＋厚み、短辺＝格子＋厚み）。ほぞの間隔も格子に合わせて変わります。', 'The short side follows from the long side and the thickness (long side = 3 × grid + thickness, short side = grid + thickness). The finger-joint spacing scales with the grid.') + (pre ? '' : T(' この寸法ではギャラリーの形もブラウザで計算するため、大きい形は数分かかります。', ' At this size the gallery forms are also computed in the browser, so large forms take a few minutes.'));
    document.querySelectorAll('[data-panel]').forEach(b => { const [a, t] = b.dataset.panel.split(',').map(Number); b.classList.toggle('active', a === state.panel.a && t === state.panel.t); });
  }
  let panelTimer = null;
  function applyPanel(a, t) {
    if (a === state.panel.a && t === state.panel.t) return;
    state.panel = { a, t }; metric = FH.Metric(a, t);
    const pp = metric.panel; panelBtnText.textContent = T('パネル ', 'Panel ') + `${fmtD(pp[0])}×${fmtD(pp[1])}×${fmtD(pp[2])}`;
    thumbCache.clear(); anaPool.cancel(); liveJob = null; stopQuake(); stopBatch();
    try { localStorage.setItem('fithouse.panel', JSON.stringify(state.panel)); } catch (e) { /* ignore */ }
    if (state.mode === 'gallery') { buildGallery(); selectForm(state.sel); }
    else {
      leftPanelBadge.hidden = true; updateBrushLabels();
      centerCreateGroup();
      const tiled = custom.tiled; customChanged(true);
      if (tiled) showTiled();
    }
    showPanelInfo();
  }
  panelBtn.addEventListener('click', () => { const open = panelPop.hidden; panelPop.hidden = !open; panelBtn.setAttribute('aria-expanded', String(open)); panelBtn.classList.toggle('active', open); if (open) { panelLen.value = Math.round((3 * state.panel.a + state.panel.t) * 10) / 10; panelThk.value = state.panel.t; showPanelInfo(); } });
  document.addEventListener('pointerdown', e => { if (!panelPop.hidden && !panelPop.contains(e.target) && !panelBtn.contains(e.target)) { panelPop.hidden = true; panelBtn.classList.remove('active'); panelBtn.setAttribute('aria-expanded', 'false'); } });
  [panelLen, panelThk].forEach(inp => inp.addEventListener('input', () => {
    showPanelInfo(); clearTimeout(panelTimer);
    panelTimer = setTimeout(() => { const p = panelFromInputs(); if (p.ok) applyPanel(p.a, p.t); }, 500);
  }));
  document.querySelectorAll('[data-panel]').forEach(b => b.addEventListener('click', () => {
    const [a, t] = b.dataset.panel.split(',').map(Number); panelLen.value = 3 * a + t; panelThk.value = t; applyPanel(a, t); showPanelInfo();
  }));

  // ------------------------------------------------------------------ animation loop
  function updateCamera() {
    const x = orbit.radius * Math.sin(orbit.phi) * Math.sin(orbit.theta), y = orbit.targetY + orbit.radius * Math.cos(orbit.phi), z = orbit.radius * Math.sin(orbit.phi) * Math.cos(orbit.theta);
    const tx = orbit.tx || 0, tz = orbit.tz || 0;
    camera.position.set(tx + x, y, tz + z); camera.lookAt(tx, orbit.targetY, tz);
  }
  // Design edition: when the form being built grows out of the view, the camera steps back just enough (never when zoomed in on purpose)
  var glide = null;
  function keepInView() {
    if (!DESIGN || state.mode !== 'create' || !custom.bodies.length || orbit.radius < orbitHome.radius * 0.7) return;
    const a = state.panel.a / 1000, t = state.panel.t / 1000, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const b of custom.bodies) for (const key of b.cubes) key.split(',').forEach((v, k) => { const q = v * a + b.off[k] * t; lo[k] = Math.min(lo[k], q); hi[k] = Math.max(hi[k], q + a); });
    if (lo[0] > hi[0]) return;
    assemblyGroup.updateMatrixWorld(true);
    const pts = []; for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) pts.push(new THREE.Vector3(x, z, -y).applyMatrix4(assemblyGroup.matrixWorld));
    const h = canvas.clientHeight || 1, hud = DOCK.matches ? document.querySelector('.stage-left').getBoundingClientRect().bottom - canvas.getBoundingClientRect().top + 6 : 58, top = 1 - 2 * Math.min(0.36, hud / h), foot = -1 + 2 * Math.min(0.3, 78 / h), was = { r: orbit.radius, y: orbit.targetY };
    const fits = (rad, y) => { orbit.radius = rad; orbit.targetY = y; updateCamera(); camera.updateMatrixWorld(true); return pts.every(p => { const v = p.clone().project(camera); return Math.abs(v.x) < 0.96 && v.y < top && v.y > foot; }); };
    let goal = null; const y1 = Math.max(was.y, (hi[2] - lo[2]) * 0.45);
    if (!fits(was.r, was.y)) for (let f = 1; f <= 2.6 && !goal; f *= 1.06) if (fits(was.r * f, y1)) goal = { r: was.r * f, y: y1 };
    orbit.radius = was.r; orbit.targetY = was.y; updateCamera(); camera.updateMatrixWorld(true);
    if (!goal) return;
    radiusRange[1] = Math.max(radiusRange[1], goal.r * 1.5); glide = { from: was, to: goal, t0: performance.now() };
  }
  function animate() {
    requestAnimationFrame(animate);
    if (glide) { const u = Math.min(1, (performance.now() - glide.t0) / 260), e = 1 - (1 - u) * (1 - u); orbit.radius = glide.from.r + (glide.to.r - glide.from.r) * e; orbit.targetY = glide.from.y + (glide.to.y - glide.from.y) * e; if (u >= 1) glide = null; }
    tickQuake(performance.now());
    if (A && A.ovl) {   // overlap markers pulse; hidden while panels move in the earthquake playback
      const now = performance.now(); A.ovl.visible = state.cutView === 'pink' && !(Q.t && Q.t.length) && state.buildStep >= A.parts.length;
      A.ovlFill.opacity = 0.72 + 0.25 * (0.5 + 0.5 * Math.sin(now / 320));   // gentle glow
    }
    updateCamera(); if (ground) tickGround(); renderer.render(scene, camera);
  }
  function resizeViewport() {
    const rect = stageWrap.getBoundingClientRect(), w = Math.max(200, Math.floor(rect.width)), h = Math.max(200, Math.floor(rect.height));
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const k = fitFor(w / h); if (k !== fitK) { const f = k / fitK; orbit.radius *= f; orbitHome.radius *= f; radiusRange[1] = Math.max(radiusRange[1], orbitHome.radius * 2); fitK = k; }   // turned: same size on screen
    renderer.setSize(w, h, false);
  }

  // ------------------------------------------------------------------ events
  let isDragging = false, lastPointer = { x: 0, y: 0 }, pointerDownPos = { x: 0, y: 0 };
  let panning = false, zooming = false, dragBtn = 0, dragMoved = false;   // CAD (Rhino) style: right-drag orbits, Shift+right/middle-drag pans, middle-drag or Ctrl+right-drag zooms
  const touchPts = new Map(); let pinch = null, multiTouch = false;     // touch: 1 finger orbits, 2 fingers pinch-zoom and pan
  function panBy(dx, dy) {          // move the point the camera looks at, in the screen plane (like CAD software)
    const k = 2 * orbit.radius * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, canvas.clientHeight);
    const R = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), U = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    orbit.tx = (orbit.tx || 0) - (R.x * dx - U.x * dy) * k; orbit.tz = (orbit.tz || 0) - (R.z * dx - U.z * dy) * k;
    orbit.targetY = Math.max(-5, Math.min(30, orbit.targetY - (R.y * dx - U.y * dy) * k));
  }
  function zoomAt(f, cx, cy) {      // scale the distance by f, keeping the point under the cursor in place (like CAD software)
    const r0 = orbit.radius, r1 = Math.max(radiusRange[0], Math.min(radiusRange[1], r0 * f)), s = r1 / r0;
    if (cx != null) { const rect = canvas.getBoundingClientRect(); panBy(-(cx - rect.left - rect.width / 2) * (1 - s), -(cy - rect.top - rect.height / 2) * (1 - s)); }
    orbit.radius = r1;
  }
  const pinchState = () => { const [a, b] = [...touchPts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  // While a finger or button is down the dock keeps its height: its text changes when a check finishes, and the 3D view (and with it
  // the point under the finger) would shift in the middle of a move
  function lockDock(on) { if (!DESIGN) return; const d = document.querySelector('.workbench > .panel'); d.style.height = on && DOCK.matches ? d.getBoundingClientRect().height + 'px' : ''; }
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, () => { if (!touchPts.size) lockDock(false); });
  canvas.addEventListener('pointerdown', e => {
    glide = null; if (!isDragging && !touchPts.size) lockDock(true);
    if (mv && mv.carry && e.button === 0) {                              // puts the module down when the button comes up again
      e.preventDefault(); mv.carry = false; mv.pid = e.pointerId; isDragging = true; dragMoved = true; try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ } moveTo(e.clientX, e.clientY); return;
    }
    if (e.pointerType === 'touch') {
      touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPts.size >= 2) { clearTimeout(holdTimer); hold = null; if (mv) endMove(false); pinch = pinchState(); multiTouch = true; isDragging = false; if (ghostMesh) ghostMesh.visible = false; try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ } return; }
    }
    dragBtn = e.button; dragMoved = false; zooming = !e.shiftKey && (e.button === 1 || (e.button === 2 && (e.ctrlKey || e.metaKey))); panning = !zooming && e.shiftKey; if (e.button === 1) e.preventDefault(); isDragging = true; lastPointer = { x: e.clientX, y: e.clientY }; pointerDownPos = { x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ } armHold(e); });
  canvas.addEventListener('pointermove', e => {
    lastHoverEv = e; if (isDragging) lateHold(e);
    if (mv) { if (touchPts.has(e.pointerId)) touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (e.pointerId === mv.pid || (mv.carry && !isDragging)) moveTo(e.clientX, e.clientY); if (!mv.carry || !isDragging) return; }
    if (touchPts.has(e.pointerId)) {
      touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPts.size >= 2 && pinch) {
        const p = pinchState();
        if (p.d > 0 && pinch.d > 0) orbit.radius = Math.max(radiusRange[0], Math.min(radiusRange[1], orbit.radius * pinch.d / p.d));
        panBy(p.x - pinch.x, p.y - pinch.y); pinch = p; return;
      }
      if (multiTouch) return;
    }
    if (!isDragging) { if (e.pointerType !== 'touch') updateGhost(e); return; }
    const tol = tapTol(e);
    if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) >= tol) {
      if (hold && !mv && quickMove(e)) { clearTimeout(holdTimer); const at = hold.at; hold = null; startMove(at); if (mv) { dragMoved = true; moveTo(e.clientX, e.clientY); return; } }
      dragMoved = true; clearTimeout(holdTimer); hold = null;
    }
    else if (DESIGN && !dragMoved) return;                      // a finger is never quite still: the view stays put until it really moves
    const dx = e.clientX - lastPointer.x, dy = e.clientY - lastPointer.y; lastPointer = { x: e.clientX, y: e.clientY };
    if (zooming) zoomAt(Math.exp(dy * 0.005), pointerDownPos.x, pointerDownPos.y);
    else if (panning || e.shiftKey) panBy(dx, dy);
    else { orbit.theta -= dx * 0.008; orbit.phi = Math.max(0.08, Math.min(Math.PI - 0.08, orbit.phi - dy * 0.008)); }   // past the horizon: from below the ground, looking up
    if (mv) mv.stale = true; else if (ghostMesh) ghostMesh.visible = false;
  });
  canvas.addEventListener('pointerup', e => {
    if (isDragging) lateHold(e); clearTimeout(holdTimer); hold = null;
    if (mv && e.pointerId === mv.pid) {
      const r = canvas.getBoundingClientRect(), inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      touchPts.delete(e.pointerId); isDragging = false; panning = false; zooming = false;
      if (!mv.moved && !mv.tiled && !mv.carried && quickMove(e)) { mv.carried = true; carryMove(); return; }      // held and let go on the spot: it stays in the hand
      endMove(inside); updateGhost(e); return;
    }
    if (touchPts.delete(e.pointerId) && multiTouch) { if (touchPts.size < 2) pinch = null; if (!touchPts.size) multiTouch = false; isDragging = false; panning = false; return; }
    isDragging = false; const wasPan = panning; panning = false;
    const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
    zooming = false;
    if (mv) { if (e.button === 2 && moved < 6 && !dragMoved) { endMove(false); updateGhost(e); } return; }      // carrying: a right drag has turned the view, a right click cancels
    if (state.mode === 'create' && moved < tapTol(e) && !dragMoved && e.button === 0 && !wasPan && !e.altKey && !touchRemove && !custom.removeMode && quickMove(e)) {
      startMove(pointerDownPos); if (mv) { mv.carried = true; carryMove(); moveTo(e.clientX, e.clientY); return; }
    }
    if (state.mode === 'create' && moved < tapTol(e) && !dragMoved && e.button === 0 && !wasPan) {
      const wasMoving = !!(A && A.posed) || !!Q.job;                 // the panels on screen are displaced: this click only stops the playback
      stopShake();
      if (!(wasMoving && custom.tiled && custom.removeMode)) placeAt(e, e.altKey || touchRemove);
      updateGhost(e);
    } else if (state.mode === 'create' && moved < 6 && !dragMoved && e.button === 2 && dragBtn === 2) {   // a right click without dragging still removes
      stopShake(); placeAt(e, true); updateGhost(e);
    }
  });
  canvas.addEventListener('pointercancel', e => { clearTimeout(holdTimer); hold = null; if (mv && e.pointerId === mv.pid) endMove(false); touchPts.delete(e.pointerId); if (!touchPts.size) { multiTouch = false; pinch = null; } isDragging = false; panning = false; zooming = false; if (ghostMesh) ghostMesh.visible = false; });
  canvas.addEventListener('pointerleave', () => { lastHoverEv = null; if (ghostMesh && !mv) ghostMesh.visible = false; });
  // a module in the hand goes back before anything else is pressed: a button, a menu, a shortcut
  window.addEventListener('pointerdown', e => { if (mv && mv.carry && e.target !== canvas) endMove(false); }, true);
  window.addEventListener('keydown', e => { if (mv && mv.carry && !/^(Escape|Shift|Control|Alt|Meta)$/.test(e.key)) { endMove(false); if (e.metaKey || e.ctrlKey) { e.preventDefault(); e.stopPropagation(); } } }, true);
  canvas.addEventListener('contextmenu', e => e.preventDefault());   // the right button orbits; a right click is handled on pointerup
  // Wheel: turning a wheel always zooms about the cursor (a smooth-scrolling mouse looks like a trackpad, so the kind is not guessed).
  // Trackpad: pinch (sent as Ctrl+wheel) zooms, a mostly sideways two-finger swipe orbits, Shift + two-finger swipe pans.
  let wheelMode = null, wheelUntil = 0, gestureScale = null;
  if (!navigator.maxTouchPoints) {   // Safari on a Mac sends a trackpad pinch as gesture events, not Ctrl+wheel; without this the whole page zooms
    canvas.addEventListener('gesturestart', e => { e.preventDefault(); gestureScale = 1; }, { passive: false });
    canvas.addEventListener('gesturechange', e => { e.preventDefault(); if (gestureScale == null) gestureScale = 1; if (mv) mv.stale = true; if (e.scale > 0) { zoomAt(gestureScale / e.scale, e.clientX, e.clientY); gestureScale = e.scale; } }, { passive: false });
    canvas.addEventListener('gestureend', e => { e.preventDefault(); gestureScale = null; }, { passive: false });
  }
  canvas.addEventListener('wheel', e => {
    e.preventDefault(); glide = null; if (mv) mv.stale = true;
    let dx = e.deltaX, dy = e.deltaY; if (e.deltaMode === 1) { dx *= 32; dy *= 32; } else if (e.deltaMode === 2) { dx *= 400; dy *= 400; }
    if (e.ctrlKey) { if (gestureScale == null) zoomAt(Math.exp(Math.max(-60, Math.min(60, dy)) * 0.01), e.clientX, e.clientY); return; }   // trackpad pinch (Chrome, Firefox, Edge)
    const now = performance.now();
    if (now > wheelUntil || !wheelMode) wheelMode = e.shiftKey ? 'pan' : Math.abs(dx) > Math.abs(dy) ? 'orbit' : 'zoom';   // one gesture keeps its kind
    wheelUntil = now + 200;
    if (wheelMode === 'pan') { panBy(-dx, -dy); if (ghostMesh && !mv) ghostMesh.visible = false; return; }
    if (wheelMode === 'orbit') { orbit.theta += dx * 0.004; if (ghostMesh && !mv) ghostMesh.visible = false; return; }
    zoomAt(Math.exp(Math.max(-400, Math.min(400, dy)) * 0.001), e.clientX, e.clientY);
  }, { passive: false });
  new ResizeObserver(() => resizeViewport()).observe(stageWrap);

  // ---- phone: Quick analysis and Play in a bar at the foot of the right panel; Add / Remove chips for touch
  var touchRemove = false;            // var: read by handlers that may run before this point of the boot
  const touchAddChip = $('touchAddChip'), touchRemChip = $('touchRemChip');
  function setTouchRemove(on) {
    touchRemove = on; touchAddChip.classList.toggle('active-add', !on); touchRemChip.classList.toggle('active-remove', on);
    touchAddChip.setAttribute('aria-pressed', String(!on)); touchRemChip.setAttribute('aria-pressed', String(on));
    const rc = $('removeChip'); if (rc) { rc.classList.toggle('active', on); rc.setAttribute('aria-pressed', String(on)); document.documentElement.classList.toggle('removing', on); }
  }
  touchAddChip.addEventListener('click', () => setTouchRemove(false)); touchRemChip.addEventListener('click', () => setTouchRemove(true));
  if (PHONE && !DESIGN) {
    const right = shakeBtn.closest('.panel'), bar = document.createElement('div'); bar.className = 'sim-actions';
    bar.appendChild(anaBtn); bar.appendChild(shakeBtn); right.appendChild(bar);
  }
  // ---- design edition: one page for computers, tablets and phones, upright or sideways
  const COMPACT = matchMedia('(orientation: portrait) and (max-width: 1100px), (max-width: 640px), (orientation: landscape) and (max-height: 560px)');
  const DOCK = matchMedia('(orientation: portrait) and (max-width: 1100px), (max-width: 640px)');
  function placeNodes() {        // narrow screens: view tools stand beside the thumb over the 3D view, form actions go to the dock
    const tools = $('stageTools'), top = document.querySelector('.top-tools'), dock = document.querySelector('.workbench > .panel');
    if (COMPACT.matches || document.documentElement.classList.contains('stage-only')) tools.append($('sectionToggleBtn'), $('resetViewBtn'));
    else { top.insertBefore($('sectionToggleBtn'), $('langBtn')); top.appendChild($('resetViewBtn')); }
    if (DOCK.matches) (state.mode === 'create' ? $('createPanelBody') : dock).appendChild(stageActions); else document.querySelector('.stage-left').insertBefore(stageActions, cutBox);
    placeDxf();
    if (camera) resizeViewport();
  }
  // F.I.T: 「DXF出力」 stands in the side panel — below Save while building, at the foot of the gallery (in its heading where the panel is a dock)
  const dxfBtn = DESIGN ? document.createElement('button') : null, dxfFoot = DESIGN ? document.createElement('div') : null;
  function placeDxf() {
    if (!dxfBtn) return;
    const build = state.mode === 'create', to = build ? $('createPanelBody') : DOCK.matches ? document.querySelector('.workbench > .panel .panel-head-actions') : dxfFoot;
    if (dxfBtn.parentElement !== to) { if (build) saveFormBtn.after(dxfBtn); else to.prepend(dxfBtn); }
    dxfFoot.hidden = to !== dxfFoot;
    dxfBtn.disabled = build ? !custom.tiled : !(current && current.parts && current.parts.length);
    dxfBtn.textContent = T('DXF出力', 'Export DXF');
    dxfBtn.title = build && !custom.tiled ? T('先にパネルを割り付けてください', 'Lay out the panels first') : T('DXF形式で書き出す（実寸・mm、パネル1枚ずつ独立、木の色）', 'Export as DXF (full size in mm, every panel a separate object, wood colour)');
  }
  if (DESIGN) {
    dxfBtn.id = 'dxfBtn'; dxfBtn.className = 'ghost-btn dxf-btn'; dxfBtn.addEventListener('click', exportDXF);
    dxfFoot.className = 'gallery-foot'; document.querySelector('.workbench > .panel').appendChild(dxfFoot);
    const tools = document.createElement('div'); tools.id = 'stageTools'; tools.className = 'stage-tools'; $('historyBtns').after(tools);
    const rb = $('resetBlocksBtn'); rb.className = 'tool-pill reset-pill'; $('historyBtns').appendChild(rb);      // beside undo and redo, in full screen as well
    const rc = document.createElement('button'); rc.id = 'removeChip'; rc.className = 'block-chip remove-chip'; rc.setAttribute('aria-pressed', 'false');
    document.querySelector('.cp-blocks .block-options').appendChild(rc); rc.addEventListener('click', () => setTouchRemove(!touchRemove));
    COMPACT.addEventListener('change', placeNodes); DOCK.addEventListener('change', placeNodes); placeNodes();
  }
  function updateDesignUI() {
    placeDxf();
    if (state.hand && !custom.bodies.some(b => b.cubes.size) && !mv) { setBrush(state.brush); return; }      // nothing left to move: back to placing
    if (!TOUCH) document.querySelectorAll('.block-chip[data-brush]').forEach(c => { c.title = c.classList.contains('active') ? T('もう一度押すと選択を外し、置いたブロックを動かすだけにします', 'Press again to let go of it: then blocks are only moved') : ''; });
    $('removeChip').textContent = T('取る', 'Remove');
    { const s = $('slabDir'), l = s.querySelectorAll('.build-label'); l[0].textContent = T('板の向き', 'Slab direction'); l[1].textContent = T('（Rキーでも切替）', '(or press R)'); s.setAttribute('aria-label', l[0].textContent);
      [T('水平', 'Flat'), T('縦（X）', 'Upright X'), T('縦（Y）', 'Upright Y')].forEach((t, i) => { s.querySelectorAll('[data-slabdir]')[i].textContent = t; }); }
    { const rb = $('resetBlocksBtn'), l = T('ブロックをすべて消してやり直す（「戻る」で元に戻せます）', 'Clear all blocks and start again (Undo brings them back)'); rb.textContent = T('リセット', 'Reset'); rb.title = l; }
    const build = state.mode === 'create' && !custom.tiled;
    stageHint.textContent = TOUCH
      ? (build ? T('タップで置く · 長押しで移動 · 指1本で回転 · 指2本で拡大', 'Tap to place · hold to move · 1 finger orbits · 2 fingers zoom') : T('指1本で回転 · 指2本で拡大と移動', '1 finger orbits · 2 fingers zoom and pan'))
      : (build && state.hand ? T('ドラッグで自由に移動（クリックで持ち上げ、再クリックで置く） · 右クリックで取る · 右ドラッグで回転', 'Drag a block to move it (or click to lift, click again to put down) · right-click to remove · right-drag to orbit') : build ? T('クリックで置く · 長押しで移動 · 右クリックで取る · 右ドラッグで回転 · ホイールで拡大', 'Click to place · hold to move · right-click to remove · right-drag to orbit · wheel to zoom') : T('右ドラッグで回転 · Shift＋右ドラッグで移動 · ホイールで拡大', 'Right-drag to orbit · Shift+right-drag to pan · wheel to zoom'));
  }
  function updatePhoneUI() {
    document.documentElement.classList.toggle('mode-create', state.mode === 'create');
    if (DESIGN) { if (DOCK.matches && stageActions.parentElement !== (state.mode === 'create' ? $('createPanelBody') : document.querySelector('.workbench > .panel'))) placeNodes(); updateDesignUI(); if (window.__stageSync) window.__stageSync(); return; }
    if (!PHONE) return;
    $('phoneHint').textContent = state.mode === 'create' && !custom.tiled ? T('タップで積む・取る · ピンチで拡大', 'Tap to add or remove · pinch to zoom')
      : T('指で回転 · ピンチで拡大', 'Drag to orbit · pinch to zoom');
    $('rotateTitle').textContent = T('スマホを横向きにしてください', 'Turn your phone sideways');
    $('rotateSub').textContent = T('FitHouse 構造シミュレーターは横画面で操作します。', 'The FitHouse structural simulator works in landscape.');
    $('touchAddChip').textContent = T('積む', 'Add'); $('touchRemChip').textContent = T('取る', 'Remove');
    if (window.__fsSync) window.__fsSync();
  }
  // ---- full screen (phone). Android: Fullscreen API + landscape lock. iPhone Safari has no Fullscreen API for pages,
  //      so the button explains "Add to Home Screen" (manifest display: fullscreen / apple-mobile-web-app-capable).
  (function initFullscreen() {
    const de = document.documentElement, fsBtn = $('fsBtn'), tip = $('fsTip');
    if (!fsBtn) return;
    const standalone = navigator.standalone === true || (window.matchMedia && (matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches));
    if (standalone) de.classList.add('standalone');
    const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
    const canFs = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !!(de.requestFullscreen || de.webkitRequestFullscreen);
    const isIOS = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const sync = () => {
      const on = !!fsEl(); de.classList.toggle('is-fs', on);
      fsBtn.setAttribute('aria-pressed', String(on));
      const lbl = on ? T('全画面を終了', 'Exit full screen') : T('全画面表示', 'Full screen');
      fsBtn.title = lbl; fsBtn.setAttribute('aria-label', lbl);
      setTimeout(resizeViewport, 60);
    };
    const showTip = () => {
      $('fsTipTitle').textContent = T('全画面で使うには', 'Using full screen');
      $('fsTipBody').textContent = isIOS
        ? T('iPhone の Safari では、ページから全画面に切り替えられません。共有ボタン（□↑）→「ホーム画面に追加」を選び、ホーム画面のアイコンから開くと、アドレスバーのない全画面で使えます。',
            'Safari on iPhone does not let a page switch to full screen. Tap Share (□↑) → "Add to Home Screen", then open the app from its icon to use it full screen without the address bar.')
        : T('このブラウザでは全画面に切り替えられませんでした。ブラウザのメニューから「ホーム画面に追加」（アプリをインストール）を選び、アイコンから開くと全画面で使えます。',
            'This browser could not switch to full screen. Choose "Add to Home screen" (Install app) from the browser menu and open it from the icon to use it full screen.');
      $('fsTipClose').textContent = T('閉じる', 'Close');
      tip.hidden = false;
    };
    $('fsTipClose').addEventListener('click', () => { tip.hidden = true; });
    tip.addEventListener('click', e => { if (e.target === tip) tip.hidden = true; });
    fsBtn.addEventListener('click', async () => {
      if (fsEl()) { try { await (document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen()); } catch (e) {} return; }
      if (!canFs()) { showTip(); return; }
      try {
        const r = de.requestFullscreen ? de.requestFullscreen({ navigationUI: 'hide' }) : de.webkitRequestFullscreen();
        if (r && r.then) await r;
        try { if (!DESIGN && screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch (e) {}
      } catch (e) { showTip(); }
    });
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    window.__fsSync = sync;
    if (DESIGN) initStageOnly({ fsEl, canFs: () => canFs() && !isIOS });
  })();
  // Design edition: the 3D view alone on the whole screen. Every bar and panel goes; placing, moving and turning work as before.
  // On iPhone and iPad only the page is rearranged: there, the browser's own full screen ends at a downward swipe, which is also how one turns the view.
  function initStageOnly({ fsEl, canFs }) {
    const de = document.documentElement, b = document.createElement('button'); b.id = 'stageFsBtn'; b.className = 'tool-pill stage-fs';
    $('fsBtn').querySelectorAll('svg').forEach(v => b.appendChild(v.cloneNode(true)));
    const label = document.createElement('span'); b.appendChild(label); stageWrap.appendChild(b);
    const rl = document.createElement('span'); rl.className = 'reset-label'; $('resetViewBtn').appendChild(rl);      // named only where there is room: full screen on a computer
    let on = false, viaBrowser = false;
    const sync = () => { const l = on ? T('全画面を終了', 'Exit full screen') : T('全画面表示', 'Full screen'); label.textContent = l; b.title = l; b.setAttribute('aria-label', l); b.setAttribute('aria-pressed', String(on)); rl.textContent = T('視点リセット', 'Reset view'); };
    const set = v => {
      if (on === v) return; on = v; if (on) { closeHelp(); $('panelPop').hidden = true; $('panelBtn').setAttribute('aria-expanded', 'false'); }
      de.classList.toggle('stage-only', on); placeNodes(); sync(); resizeViewport(); requestAnimationFrame(keepInView);
    };
    b.addEventListener('click', async () => {
      const v = !on; set(v); b.blur();
      try {
        if (v && canFs() && !fsEl()) { await (de.requestFullscreen ? de.requestFullscreen({ navigationUI: 'hide' }) : de.webkitRequestFullscreen()); viaBrowser = true; if (!on) await (document.exitFullscreen || document.webkitExitFullscreen).call(document); }
        else if (!v && fsEl()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      } catch (e) { /* refused: the page itself is still all 3D view */ }
    });
    const left = () => { if (fsEl()) viaBrowser = true; else if (viaBrowser) { viaBrowser = false; set(false); } };
    document.addEventListener('fullscreenchange', left); document.addEventListener('webkitfullscreenchange', left);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && on && !mv && !fsEl()) set(false); }, true);
    window.__stageSync = sync; sync();
  }
  modeGalleryBtn.addEventListener('click', () => { if (state.mode !== 'gallery') enterGallery(); });
  modeCreateBtn.addEventListener('click', () => { if (state.mode !== 'create') enterCreate(false); });
  // hand (F.I.T with a mouse): no block is chosen, a click places nothing and blocks are only moved by pressing and holding
  const setBrush = (br, hand) => {
    state.brush = br; state.hand = !!hand;
    document.querySelectorAll('.block-chip[data-brush]').forEach(c => { const on = c.dataset.brush === br && !state.hand; c.classList.toggle('active', on); if (DESIGN) c.setAttribute('aria-pressed', String(on)); });
    barDir.hidden = state.hand || state.brush !== 'bar'; if ($('slabDir')) $('slabDir').hidden = state.hand || state.brush !== 'slab';
    if (DESIGN) updateDesignUI(); canvas.classList.toggle('hand', state.hand); if (!state.hand) canvas.classList.remove('can-grab');
    if (lastHoverEv) updateGhost(lastHoverEv);
  };
  document.querySelectorAll('.block-chip[data-brush]').forEach(chip => chip.addEventListener('click', () => { if (DESIGN && touchRemove) setTouchRemove(false);
    const br = chip.dataset.brush; setBrush(br, DESIGN && !TOUCH && !state.hand && state.brush === br && custom.bodies.some(b => b.cubes.size)); }));      // the chosen block once more: let go of it
  const setBarDir = d => { state.barDir = d; document.querySelectorAll('[data-bardir]').forEach(b => b.classList.toggle('active', +b.dataset.bardir === d)); if (lastHoverEv) updateGhost(lastHoverEv); };
  document.querySelectorAll('[data-bardir]').forEach(b => b.addEventListener('click', () => setBarDir(+b.dataset.bardir)));
  // F.I.T: the slab can stand as well. Flat, standing along X (thin in Y), standing along Y (thin in X)
  const SLAB_DIRS = [2, 1, 0];
  const setSlabDir = d => { state.slabDir = d; document.querySelectorAll('[data-slabdir]').forEach(b => { b.classList.toggle('active', +b.dataset.slabdir === d); b.setAttribute('aria-pressed', String(+b.dataset.slabdir === d)); }); if (lastHoverEv) updateGhost(lastHoverEv); };
  if (DESIGN) {
    const box = document.createElement('div'); box.className = 'bar-dir'; box.id = 'slabDir'; box.hidden = true; box.setAttribute('role', 'group');
    box.innerHTML = '<span class="build-label"></span>' + SLAB_DIRS.map(d => `<button class="tool-pill" data-slabdir="${d}"></button>`).join('') + '<span class="build-label"></span>';
    document.querySelector('.block-chip[data-brush="slab"]').after(box);
    box.querySelectorAll('[data-slabdir]').forEach(b => b.addEventListener('click', () => setSlabDir(+b.dataset.slabdir))); setSlabDir(2);
  }
  const BRUSH_KEYS = DESIGN ? { '1': '3', '2': 'slab', '3': 'bar' } : { '1': '3', '2': 'slab', '3': 'bar', '4': '1' };      // F.I.T has no single-cell block
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && mv) { endMove(false); isDragging = false; dragMoved = true; return; }
    if (e.key === 'Alt') { altHeld = true; if (lastHoverEv) updateGhost(lastHoverEv); }
    if (state.mode !== 'create') return;
    const t = document.activeElement; if (t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable)) return;
    if (!e.metaKey && !e.ctrlKey && BRUSH_KEYS[e.key]) { setBrush(BRUSH_KEYS[e.key]); return; }
    if (state.brush === 'bar' && (e.key === 'r' || e.key === 'R')) setBarDir((state.barDir + 1) % 3);
    if (DESIGN && state.brush === 'slab' && (e.key === 'r' || e.key === 'R')) setSlabDir(SLAB_DIRS[(SLAB_DIRS.indexOf(state.slabDir) + 1) % 3]);
  });
  document.addEventListener('keyup', e => { if (e.key === 'Alt') { altHeld = false; if (lastHoverEv) updateGhost(lastHoverEv); } });
  window.addEventListener('blur', () => { if (altHeld) { altHeld = false; if (ghostMesh) ghostMesh.visible = false; } });
  const snapBtn = $('snapBtn');
  snapBtn.addEventListener('click', () => { state.snap3 = !state.snap3; snapBtn.classList.toggle('active', state.snap3); snapBtn.setAttribute('aria-pressed', String(state.snap3)); snapBtn.textContent = snapLabel(); });
  const snapLabel = () => state.snap3 ? T('3マス単位に揃える：オン', 'Snap to 3-cell grid: on') : T('3マス単位に揃える：オフ', 'Snap to 3-cell grid: off');
  addBodyBtn.addEventListener('click', () => { custom.pendingNew = !custom.pendingNew; addBodyBtn.classList.toggle('active', custom.pendingNew); addBodyBtn.textContent = addBodyLabel(); refreshCreateStatus(); });
  const addBodyLabel = () => custom.pendingNew ? T('次のクリックで別の塊を開始（取り消す）', 'Next click starts a separate shell (cancel)') : T('＋ 別の塊として積む', '+ Start a separate shell');
  $('undoBtn').addEventListener('click', undo);
  $('redoBtn').addEventListener('click', redo);
  // usual shortcuts while building: undo / redo / save
  document.addEventListener('keydown', e => {
    if (state.mode !== 'create') return;
    const t = document.activeElement, typing = t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable);
    const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
    if (mod && k === 's') { e.preventDefault(); if (!saveFormBtn.disabled) saveCurrent(); return; }
    if (typing) return;
    if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if ((mod && k === 'z' && e.shiftKey) || (e.ctrlKey && !e.metaKey && k === 'y')) { e.preventDefault(); redo(); }
  });
  $('resetBlocksBtn').addEventListener('click', () => {
    pushHistory(); custom.history[custom.history.length - 1].doc = docNow(); if (DESIGN && touchRemove) setTouchRemove(false);
    custom.id = null; custom.owner = null; custom.name = ''; formNameInput.value = ''; custom.bodies = []; custom.floors = 1; centerCreateGroup(); leftPanelTitle.textContent = T('自分でつくる', 'Build your own'); customChanged(); updateSaveBtn();
  });
  tileBtn.addEventListener('click', () => runTiling().then(updateSaveBtn));
  saveFormBtn.addEventListener('click', saveCurrent);
  formNameInput.addEventListener('input', () => { custom.name = formNameInput.value; updateResetBtn(); if (current) { current.title = custom.name || T('オリジナル形状', 'Custom form'); stageFormName.textContent = current.title; } });

  fixToggleBtn.addEventListener('click', () => { state.fixed = !state.fixed; fixToggleBtn.classList.toggle('active', state.fixed); fixToggleBtn.setAttribute('aria-pressed', String(state.fixed)); stopShake(); stopBatch(); updateUI(); });
  const sectionBar = $('sectionBar'), secSlider = $('secSlider'), secX = $('secX'), secY = $('secY');
  sectionToggleBtn.addEventListener('click', () => { state.sectionCut = !state.sectionCut; sectionToggleBtn.classList.toggle('active', state.sectionCut); sectionToggleBtn.setAttribute('aria-pressed', String(state.sectionCut)); applySection(); paint(); });
  secSlider.addEventListener('input', e => { state.secPos = parseFloat(e.target.value); updateSliderFill(secSlider, '#171717'); applySection(); });
  [secX, secY].forEach(b => b.addEventListener('click', () => { state.secAxis = b === secX ? 'x' : 'y'; secX.classList.toggle('active', state.secAxis === 'x'); secY.classList.toggle('active', state.secAxis === 'y'); applySection(); }));
  updateSliderFill(secSlider, '#171717');
  weakToggleBtn.addEventListener('click', () => { state.showWeak = !state.showWeak; weakToggleBtn.classList.toggle('active-accent', state.showWeak); weakToggleBtn.setAttribute('aria-pressed', String(state.showWeak)); paint(); });
  staticBox.addEventListener('toggle', () => { if (staticBox.open) updateUI(); else paint(); });
  resetViewBtn.addEventListener('click', () => { orbit = Object.assign({}, orbitHome); glide = null; keepInView(); });
  document.querySelectorAll('#viewPresets [data-view]').forEach(b => b.addEventListener('click', () => {
    const v = b.dataset.view;
    if (v === 'front') { orbit.theta = 0; orbit.phi = Math.PI / 2; }
    else if (v === 'side') { orbit.theta = Math.PI / 2; orbit.phi = Math.PI / 2; }
    else if (v === 'top') { orbit.theta = 0; orbit.phi = 0.08; }
    else { orbit.theta = orbitHome.theta; orbit.phi = orbitHome.phi; }
  }));
  document.querySelectorAll('#clearChips [data-clear]').forEach(b => b.addEventListener('click', () => {
    state.clear = parseFloat(b.dataset.clear); stopShake(); stopBatch(); updateUI();
  }));
  document.querySelectorAll('#screwChips [data-screw]').forEach(b => b.addEventListener('click', () => {
    state.screws = parseInt(b.dataset.screw, 10); stopShake(); stopBatch(); updateUI();
  }));
  let anaTimer = null;
  const debouncedUI = () => { clearTimeout(anaTimer); anaTimer = setTimeout(updateUI, 350); };
  dirSlider.addEventListener('input', e => { state.direction = parseInt(e.target.value, 10); stopShake(); stopBatch(); updateUI(); });
  qpPlay.addEventListener('click', () => { if (!Q.t.length) return; if (!Q.playing && Q.done && Q.playT >= Q.t[Q.t.length - 1] - 1e-6) Q.playT = 0; Q.playing = !Q.playing; setPlayIcon(); drawChart(); });
  qpSlider.addEventListener('input', e => { const avail = Q.t.length ? Q.t[Q.t.length - 1] : 0; Q.playT = Math.min(avail, parseInt(e.target.value, 10) / 1000 * Q.dur); Q.playing = false; setPlayIcon(); drawChart(); });
  frictionSlider.addEventListener('input', e => { state.friction = parseFloat(e.target.value); stopShake(); stopBatch(); frictionVal.textContent = state.friction.toFixed(2); updateSliderFill(frictionSlider, '#171717'); debouncedUI(); });
  groundSlider.addEventListener('input', e => { state.ground = parseFloat(e.target.value); stopShake(); stopBatch(); updateUI(); });
  buildOrderSlider.addEventListener('input', e => { stopBuildPlay(); stopQuake(); state.buildStep = parseInt(e.target.value, 10); updateBuildStepUI(); });

  let buildTimer = null;
  function stopBuildPlay() { state.playingBuild = false; if (buildTimer) clearInterval(buildTimer); buildTimer = null; playBuildBtn.classList.remove('playing'); playIcon.innerHTML = '<polygon points="6,4 20,12 6,20"/>'; }
  playBuildBtn.addEventListener('click', () => {
    if (state.playingBuild) { stopBuildPlay(); return; }
    const max = current && current.parts ? current.parts.length : 0; if (!max) return;
    stopQuake(); if (state.buildStep >= max) state.buildStep = 0;
    state.playingBuild = true; playBuildBtn.classList.add('playing');
    playIcon.innerHTML = '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>';
    const per = Math.max(1, Math.round(max / 90)); updateBuildStepUI();
    buildTimer = setInterval(() => { if (state.buildStep >= max) stopBuildPlay(); else { state.buildStep = Math.min(max, state.buildStep + per); updateBuildStepUI(); } }, 60);
  });
  shakeBtn.addEventListener('click', () => {
    if (Q.job) { stopQuake(); updateUI(); return; }
    const L = LEVELS[state.level];
    if (Q.cond === condKey(state.rec, L.I) && Q.t.length) { Q.playT = 0; Q.playing = true; setPlayIcon(); quakePlayer.hidden = false; return; }
    startQuake();
  });

  // ------------------------------------------------------------------ "?" explanations
  const HELP = {
    remove: () => `<h3>パネルを外す</h3><ul>
      <li>オンにして外したいパネルをクリックすると、そのパネルがない状態で「解析する」や「シミュレーション再生」で計算できます。</li>
      <li>外したパネルは、上の「戻る」（Ctrl＋Z）で1枚ずつ戻せます。「進む」（Ctrl＋Shift＋Z）でもう一度外せます。</li>
      <li>オンの間は、形をクリックしてもブロック表示に戻りません。オフにすると、形をクリックしてブロック表示に戻り、形を直せます。</li>
      <li>地面に接しているパネルをすべて外すことはできません（残りの形が宙に浮いてしまうため）。</li>
      <li>保存すると外した状態も記録され、「形を編集」で開き直すと外したパネルも元どおり扱えます。</li></ul>`,
    create: () => `<h3>つくるの使い方</h3><ul>
      <li>地面かブロックの面をクリックすると、選んだブロックを積めます。右クリック（または Alt を押しながらクリック）で取り除きます。Alt を押している間は消える範囲が赤く表示されます。</li>
      <li>視点の操作はCADソフト（Rhino）と同じです。<b>マウス：</b>右ボタンでドラッグすると視点が回ります（地面の下に回り込んで見上げることもできます）。Shift＋右ドラッグで平行に移動します。ホイールを回す、またはホイールを押しながらドラッグすると拡大・縮小します（Ctrl＋右ドラッグでも同じです）。<b>トラックパッド：</b>2本指で上下になぞるかピンチで拡大・縮小、2本指で左右になぞると回転、Shift＋2本指で移動します。クリックしたままなぞると自由に回せます。左ドラッグでも回せます。</li>
      <li>大きいブロックは、かざしたマスを中心に1マス単位で動かせます。数字キー <b>1〜4</b> でブロックの種類を切り替えられます。</li>
      <li>3×1×1マスの棒は「棒の向き」（またはRキー）で X・Y・縦 を切り替えます。</li>
      <li>3×3×3マスを2段・3段に積むと「階の分け方」が出ます。「吹き抜け」は背の高い1つの部屋、「2階建」「3階建」は3マスごとに床を入れた形です。階の境目には、下の階の天井と上の階の床を兼ねるパネルを1枚だけ入れます（2枚重ねにはしません）。上の階の壁は、そのパネルの縁に下端をかみ合わせて立てます。このため境目では、上の階の壁の下端と、兼用パネルや下の階の壁の上端が同じ場所に入る所ができます。ピンクで光るのは、その実際に重なる所だけです（1階建でパネルの角が重なる所と同じ示し方です）。重なる所は、垂直の面で切り分け（上下には分けません）、2枚とも必ず削って組みます。削る場所は、残った突起が標準のいちばん細い突起（幅1マス）より細くなったり、厚さが薄くなったりしないように、2枚に振り分けます（量の差は2倍まで）。残る形ごとの強さを前もって計算した表を使い、細い所・薄い所がいちばん少ないもの、次に新しいパネルの種類がいちばん少ないもの、その中で自重でのずれが小さいものの順に、並べ方と削り方を選びます。右の「新しく必要なパネル」に、型ごとの枚数・削る場所・寸法を表示します。</li>
      <li>割り付けのあと、「パネルを外す」をオンにして形のパネルをクリックすると、そのパネルを1枚ずつ外せます。外した状態のまま「解析する」や「シミュレーション再生」で計算できます（「戻る」で1枚ずつ戻せます。保存すると外した状態も記録されます）。</li>
      <li>上の「DXF」で、表示中の形を実寸（mm）のDXFファイルに書き出せます。パネルは1枚ずつ独立した立体（ポリフェイスメッシュ）で、床・壁・屋根の画層に分かれ、色はすべて木の色です。</li>
      <li>青くなったら「パネルを割り付ける」で、パネルの並べ方を表示します。組める並べ方の中から、壁のパネルを縦向きに、天井・屋根のパネルを両端が壁に載る向きにした、構造的に最も強い並べ方を自動で選びます（すべての並べ方を比べています）。そのあと右側の「シミュレーション再生」で地震の揺れを試せます。</li></ul>`,
    colors: () => `<h3>青と赤の意味</h3><p>ブロックを置く前にかざした段階で、置いたあとの形を自動で調べます。</p><ul>
      <li><b style="color:#4f86e8">青</b>：同じパネルだけで、カットせず、重ならずに、閉じた殻として組める形です。</li>
      <li><b style="color:#eb4721">赤</b>：組めない形です。辺や点だけで接している、表面のマス数が3の倍数でない、凹みの向きがパネルのほぞと合わない、のいずれかです。</li>
      <li><b style="color:#d9a400">黄</b>：1つの殻として組めますが、どの並べ方でも、パネルの角（厚み分の立方体）が2枚で重なる所が残ります。重なりが最も少ない並べ方を探し、割り付けると重なる所だけを光らせて表示します。</li>
      <li>灰色：確認中、または時間内に判定できなかった形です。</li>
      <li><b style="color:#e0369f">ピンク</b>：実際に組んだときに、2枚のパネルが同じ場所に入る所（パネルの厚みの角）です。組むときは、垂直の面で切り分けて、2枚とも削ります。${DESIGN ? '3Dの上' : '右'}の「削った形」を押すと、削ったあとの形を型ごとに色分けして見られます。「2階建」「3階建」では、階の境目で上の階の壁の下端が重なる所に出ます。ブロックの段階では、組めるかどうかの確認が終わると表示されます。</li></ul>
      <p>判定は、考えられるパネルの並べ方をすべて調べています（数理最適化による全探索）。角のほぞはすべて同じ向きに出るため、たとえば平らな台の両端に、向きの違う塔を立てると、隙間なくは閉じられなくなります。</p>`,
    form: () => { const k = current && presetKey(current.sel), f = k ? builtin(k) : null; return f ? `<h3>${esc(f.code)} ${esc(f.name)}</h3><p>${esc(f.desc)}</p>` : '<p>この形には説明がありません。</p>'; },
    model: () => `<h3>地震の計算の方法と根拠</h3>
      <p>パネルは、<b>OSB（両面 12mm）で断熱材 EPS（ビーズ法ポリスチレン）を挟んだ構造用断熱パネル</b>とし、1枚ずつを変形しない塊（剛体）として扱います。パネルどうしは<b>接着もビス留めもせず、人の手で組むだけ</b>という前提です。ほぞの面が触れ合っている所だけで押し合い、摩擦で滑りに抵抗します（引っ張る力には抵抗しません）。ほぞには手作業による<b>すき間（あそび）</b>があるものとします。押されたEPSはつぶれます（元に戻らない変形）。そこへ震度に合わせた標準の地震の揺れを入れ、約0.00006秒ごとに全パネルの動きを計算します（個別要素法。石積みやブロック構造の地震解析で使われる方法です）。</p>
      <h4>使っている値</h4><table>
      <tr><td>パネルの構成と重さ</td><td>OSB 12mm＋EPS 96mm＋OSB 12mm（厚さ120mm）。OSBの密度 640 kg/m³（JAS構造用パネル12mmの測定平均 639）、EPSの密度 20 kg/m³。パネル全体では約144 kg/m³（ほぞ付き1枚 880×2400 で約30kg）</td></tr>
      <tr><td>パネルどうしの摩擦</td><td>静止0.40・滑り出したあと0.30（OSB・EPSの面どうし。木質材料の静止摩擦係数は0.25〜0.5、滑り出したあとは静止の0.6〜0.9倍）</td></tr>
      <tr><td>地面（基礎）との摩擦</td><td>0.40（欧州の木構造規準 EN 1995-2 の木材とコンクリートの値）。「基礎に固定」では滑らないものとします（浮き上がりは起こります）</td></tr>
      <tr><td>接触面の硬さ</td><td>パネルの<b>面</b>が押される所は、OSB と EPS が重なって縮むため柔らかく、面積1m²あたり約5×10⁷ N/m（EPS のヤング係数 約5 N/mm² ÷ 0.096 m）。パネルの<b>端（小口）</b>どうしが押し合う所は、OSB の2枚が力を受けるため硬く、約3×10⁹ N/m（OSB の面内ヤング係数 3,500 N/mm²、EN 12369-1）</td></tr>
      <tr><td>EPS のつぶれ</td><td>EPS 100 相当：10%縮んだときの圧縮応力 0.10 N/mm²（EN 13163）。その0.85倍で降伏し、縮むほど少し硬くなります。OSB の表板が力を広げるので、つぶれる面積は接触面の1.2倍とします</td></tr>
      <tr><td>ほぞのすき間</td><td>既定は各面 0.5mm（合計 1mm、手加工を想定）。右パネルで「0mm（ぴったり）」に切り替えられます（すき間がわずかでも、下に支えのない水平のパネルは摩擦で留まれず落ちますが、すき間ゼロやビスありにすると挙動が変わります）</td></tr>
      <tr><td>ビス・接着</td><td>接着はなし。既定はビスなし（接触と摩擦のみ）ですが、右パネルで「各接合1本」のビス留めに切り替えられます</td></tr>
      <tr><td>ぶつかったときの跳ね返り</td><td>ほとんど跳ねない設定（反発係数 約0.16）</td></tr></table>
      <h4>計算が正しいかの確認</h4><table>
      <tr><th>確かめたこと</th><th>理論・公表値</th><th>この計算</th></tr>
      <tr><td>揺れる地面の上を滑る箱（Newmarkの方法）</td><td>8.8 mm</td><td>8.9 mm</td></tr>
      <tr><td>立てたパネル（厚120・高2400）が浮き始める揺れ</td><td>0.050 g</td><td>0.052 g</td></tr>
      <tr><td>傾けて離した塊が倒れ戻るまでの時間（Housner）</td><td>0.387 秒</td><td>0.385 秒</td></tr>
      <tr><td>着地の衝突で回転の速さが減る割合（Housner）</td><td>0.85</td><td>0.87</td></tr>
      <tr><td>震度の計算（気象庁の算出方法）を実際の4地震の記録で確認</td><td>6.4 / 6.0 / 6.2 / 6.2</td><td>6.4 / 6.0 / 6.2 / 6.2</td></tr>
      <tr><td>時間の刻みを3分の1にしたとき（立方体・震度7）</td><td>—</td><td>結果が一致</td></tr></table>
      <h4>この計算でわからないこと</h4><ul>
      <li>実際のほぞのすき間。結果はこれに大きく左右されます。ビスや受け材で留めれば、結果は大きく変わります（この計算には含めていません）。</li>
      <li>パネル自体の曲げ・せん断変形、OSB 表板のはがれ、EPS のクリープ（長期の縮み）、湿気による変化、地盤による揺れの増幅。</li>
      <li>ほぞが半分以上外れたあとの崩れ方。揺れの終わりまで動きを計算して表示しますが、新しくぶつかる所はパネルの芯の箱どうしの簡略な接触で扱うため、目安です。</li>
      <li>パネルが揺れ動く様子（ロッキング）は、わずかな条件の違いで変わることがあります。隣り合う震度の結果もあわせて見てください。実際の地震は、同じ震度でも揺れ方が違います。</li>
      <li>模型や実物での振動実験による確認はまだしていません。実際に建てる前には、構造の専門家による確認と実験が必要です。</li></ul>`,
    records: () => `<h3>入力する揺れ</h3><p>特定の地震の記録ではなく、建築の耐震設計で使う標準的な揺れを1種類作って使っています。</p><ul>
      <li>揺れの周期ごとの強さ（加速度応答スペクトル）を、建築基準法の告示（平成12年建設省告示第1461号）の設計用スペクトルの形に合わせています（ずれ15%以内）。</li>
      <li>水平2方向（X・Y）と上下方向（Z、縦揺れ）の3方向に、それぞれ別々の揺れを同時に入れます。長さは30秒で、3秒かけて強まり、15秒まで強く揺れ、その後おさまります。</li>
      <li>上下方向：建築基準法には上下動の設計用スペクトルがないため、欧州の耐震規準（Eurocode 8、EN 1998-1 3.2.2.3、タイプ1）の上下動スペクトルの形を使い、短い周期の揺れを多く含むようにしています。強さは水平の2/3（日本の実務で慣用の比。観測記録でも上下動の最大加速度は水平の1/2〜2/3程度）に合わせています。最大加速度は水平のおよそ0.65倍です。</li>
      <li>この揺れの大きさを一様に拡大・縮小し、気象庁の「計測震度の算出方法」で計算した値が、選んだ震度の真ん中になるようにしています（計測震度は3方向の揺れから計算します）。</li></ul>
      <p>同じ震度でも、実際の地震では揺れ方（周期や続く時間）が地震ごとに違い、結果も変わります。この標準の揺れは、そうした個別の違いを除いて、震度だけで形どうしを比べるためのものです。</p>`,

    shindo: () => `<h3>震度について</h3><p>震度は、その場所がどれだけ強く揺れたかを表します。この計算では、標準の揺れの大きさを一様に拡大・縮小して、気象庁の「計測震度の算出方法」で計算した値が、それぞれの震度の真ん中になるように合わせています。</p><table>
      <tr><th>震度</th><th>計測震度の範囲</th><th>合わせた値</th></tr>
      <tr><td>5弱</td><td>4.5〜5.0</td><td>4.75</td></tr><tr><td>5強</td><td>5.0〜5.5</td><td>5.25</td></tr><tr><td>6弱</td><td>5.5〜6.0</td><td>5.75</td></tr><tr><td>6強</td><td>6.0〜6.5</td><td>6.25</td></tr><tr><td>7</td><td>6.5以上</td><td>6.75</td></tr></table>
      <p><b>マグニチュードを使わない理由：</b>マグニチュードは地震そのものの大きさで、建物がどれだけ揺れるかは、震源からの距離や地盤で大きく変わります（同じM7.3でも、震源の近くは震度7、遠くは震度4など）。建物の強さを表すには、その場所の揺れの強さである震度が適しています。</p>`,
    press: () => `<h3>断熱材（EPS）にかかる最大の圧力</h3><p>パネルの<b>面</b>が隣のパネルに押される所で、押す力を接触面の面積で割った値の最大です。面を押されると、OSB の表板の下の EPS が力を受けます。揺れでパネルが傾くと、角の小さな面積に力が集中して大きくなります。</p><p>目安の 0.10 N/mm² は、EPS 100（EN 13163）が10%縮むときの圧縮応力です。これに近づくと EPS がつぶれ始め、元に戻りません。つぶれた深さも表示します。5mmを超えると「損傷」と判定します。</p><p>壁や上の階の重さがパネルの面にかかる所（床の上に立つ壁の下など）は、構造用断熱パネルの弱点です。実際の施工では、こうした所に木材の受け材を入れるのが一般的です。</p>`,
    hang: () => `<h3>摩擦だけで支えるパネル・自重でのずれ</h3><p>真下に支えるパネル（や地面）がつながっていない水平のパネルの枚数です。天井や張り出しの下面になるパネルで、両脇のほぞとの摩擦だけで留まっています。</p><p>接着しない場合、このパネルが落ちずに留まるかどうかは、ほぞのきつさ（加工精度）とビスに大きく左右されます。この計算では、ほぞに各面0.5mmのすき間があり、ビスでは留めていないものとしています。実際に組むときは、このパネルをビスや受け材で確実に留め、組んだあとに下がらないか確かめてください。</p><p>「地震の前に自重でずれた量」は、組み上げたあと自分の重さだけで、隣のパネルとの間に生じたずれの最大値です。地震の結果（部材どうしのずれ・残ったずれ）は、ここから地震によって増えた分を表します。ほぞが外れたかどうか（倒壊の判定）は、両方を合わせた量で判定します。</p>`,
    grades: () => `<h3>判定の基準</h3><table>
      <tr><th>表示</th><th>判定</th><th>基準</th></tr>
      <tr><td style="color:#73c575">○</td><td>無被害</td><td>地震による、隣り合うパネルどうしのずれが最大2mm未満（地面からの浮き上がりも5mm未満）</td></tr>
      <tr><td style="color:#a9c95a">△</td><td>軽微</td><td>ずれが最大10mm未満で、揺れのあとに残るずれが5mm未満</td></tr>
      <tr><td style="color:#e59a24">▲</td><td>損傷</td><td>はっきりずれる・浮き上がる、または EPS が5mmを超えてつぶれるが、ほぞは外れない</td></tr>
      <tr><td style="color:#eb4721">×</td><td>倒壊の恐れ</td><td>ずれ（自重でのずれを含む合計）がパネルの厚みの半分＝ほぞの深さの半分を超えた（ほぞが外れ始めた）</td></tr></table>
      <p>形全体が地面の上を滑ることは、パネルが外れないので判定には入れず、別に「形全体が地面を滑った距離」として表示します。</p>
      <p>ギャラリーの基本の形は、パネル880×2400×120、パネルどうしの摩擦0.40、地面に置いただけ（摩擦0.4）、揺れの向き0°で計算済みです。条件を変えたときや、つくった形は「シミュレーション再生」でその場で計算します。</p>`,
    friction: () => `<h3>パネルどうしの摩擦係数</h3><p>パネルどうしが滑り始めるときの、押しつける力に対する横向きの力の割合です。OSB の表面や EPS の切り口どうしでは0.3〜0.5程度で、表面の状態や湿り気で変わります。滑り出したあとは、この値の0.75倍として計算します。</p>`,
    static: () => `<h3>ゆっくり押したときの限界（簡易計算）</h3><p>地震の揺れを、ゆっくりと一定に増えていく横向きの力に置き換えて、パネルが動き出す限界を求める簡易な計算です（数値は、自重に対する横向きの力の割合）。</p><p>この方法は、パネルどうしを押しつけ合う力を都合よく仮定できてしまうため、摩擦だけで留まっているパネルがある形では強めに出ます。また、実際の地震は短い時間で向きが変わるため、この値を少し超えても倒れるとは限りません。判定には上の「シミュレーション再生」の結果を使ってください。「震度に直すと」は、標準の揺れの最大加速度がこの値に達する震度です。</p><p>ギャラリーの形は計算済みです。自分でつくった形は「解析する」を押すと、開いているパソコンのCPUで、摩擦・地面・揺れの向きのすべての条件と、震度5弱〜7の揺れをまとめて計算します。終わると、条件を変えてもすぐに結果が出ます。</p>`,
  };
  const FORM_EN = {
    S1: 'A bridge built from two closed shells that corbel out from each bank and lean on each other at the crown – the principle of Japan’s Saruhashi bridge.',
    S2: 'A dome made of closed boxes crib-stacked in a pinwheel pattern, each course stepping inward until the space closes. A chamber with an entrance.',
    S3: 'Four corbelled beams whose tips rest on one another – a reciprocal structure. Its four-fold symmetry is impossible for a single shell.',
    S4: 'A single closed shell stepped up into one corner in a 3:2:1 ratio. High capacity from very few parts.',
    CUBE: 'A 3×3×3-grid cube, the same as the original data. 18 panels.',
    C1: 'Two cubes interpenetrating, offset along their body diagonal.',
    C2: 'A cube with six of its eight corners cut away, keeping the two on the axis. Seen along the diagonal it reads as a hexagon.',
    C3: 'Three arms, each turned 120° about the diagonal. A chiral form.',
    C4: 'Three square prisms interpenetrating, each shifted along the diagonal. Seen along the axis they form a six-pointed star.',
    C5: 'A pinwheel with rotoreflection symmetry (S6): six arms twisting about the diagonal.',
    C6: 'A burr-like form with six arms – D3d, the highest symmetry this panel can reach.',
    C7: 'A tower of eight boxes stacked with alternating one-module offsets.',
  };
  const formName = f => T(f.name, f.en || f.name);
  const formDesc = f => T(f.desc, FORM_EN[f.key] || '');
  const HELP_EN = {
    remove: () => `<h3>Taking panels out</h3><ul>
      <li>Turn this on and click panels to take them out; “Analyse” and “Play simulation” then work on the form without them.</li>
      <li>“Undo” at the top (Ctrl+Z) puts them back one by one; “Redo” (Ctrl+Shift+Z) takes them out again.</li>
      <li>While this is on, clicking the form does not go back to blocks. Turn it off and click the form to return to blocks and edit the shape.</li>
      <li>You cannot take out every panel that touches the ground (the rest would float in the air).</li>
      <li>Saving keeps the panels taken out; “Edit form” brings them back as they were.</li></ul>`,
    create: () => `<h3>How to use Build</h3><ul>
      <li>Click the ground or the face of a block to add the selected block. Right-click (or Alt+click) a block to remove it; holding Alt highlights the cells to be removed in red.</li>
      <li>The view works as in CAD software (Rhino). <b>Mouse:</b> right-drag orbits (you can also go below the ground and look up); Shift+right-drag pans; turning the wheel or dragging with it pressed zooms, and so does Ctrl+right-drag. <b>Trackpad:</b> pinch or a two-finger up/down swipe zooms, a sideways two-finger swipe orbits, Shift+two-finger swipe pans; click and drag to orbit freely. Left-drag also orbits.</li>
      <li>Large blocks are centred on the cell under the pointer and move in one-cell steps. Press keys <b>1–4</b> to switch block types.</li>
      <li>Set the direction of the 3×1×1 bar with “Bar direction” (X, Y or vertical), or press R.</li>
      <li>Stack 3×3×3 cubes two or three high and “Storeys” appears. “One tall room” keeps a single high room; “2 storeys” / “3 storeys” put a floor every 3 cells. At each storey level one panel is both the ceiling below and the floor above (never two stacked layers). The walls of the storey above interlock with the edge of that panel, so at the level the bottom edge of an upper wall takes the same place as that panel or the top of a lower wall in some spots. Only those real overlaps glow pink (as with overlapping corners of a single storey). The overlap is divided by upright planes and both panels are always trimmed. The cuts are shared out between the two (at most 2 to 1) so that no finger is left narrower than the narrowest standard one or thinner than the panel. Using a table of strengths worked out beforehand for every shape a cut can leave, the layout and the cuts are chosen for the fewest thin places first, then the fewest new panel types, then the least sag under self-weight; “New panels needed” on the right lists each type with its number, cuts and dimensions.</li>
      <li>After the layout, turn on “Take out panels” and click panels of the form to take them out one by one. Analyse or shake the form as it is (“Undo” puts them back one by one; saving keeps the panels taken out).</li>
      <li>“DXF” above exports the shown form full size (mm). Every panel is a separate solid (polyface mesh) on a floor, wall or roof layer, all in a wood colour.</li>
      <li>When the blocks turn blue, “Lay out panels” shows how the panels fit. Of all the layouts that close the form, it picks the strongest: wall panels standing upright and roof/ceiling panels resting on walls at both ends (every layout is compared). Then use “Play simulation” on the right to test the form in an earthquake.</li></ul>`,
    colors: () => `<h3>What blue and red mean</h3><p>As soon as you hover over a spot, the page checks the shape you would get by placing the block there.</p><ul>
      <li><b style="color:#4f86e8">Blue</b>: the shape can be closed with this single panel type – no cutting and no overlaps.</li>
      <li><b style="color:#eb4721">Red</b>: it cannot. Either blocks meet only along an edge or at a corner, the surface is not a multiple of 3 cells, or a recess faces a direction the finger joints cannot follow.</li>
      <li><b style="color:#d9a400">Yellow</b>: it closes as one shell, but in every layout some panel corners (a cube one thickness wide) end up shared by two panels. The layout with the fewest overlaps is used, and after “Lay out panels” only the overlapping spots glow.</li>
      <li>Grey: still checking, or the check ran out of time.</li>
      <li><b style="color:#e0369f">Pink</b>: where two panels take the same place once built (a cube one thickness wide); upright planes divide the overlap and both are trimmed. “Trimmed” ${DESIGN ? 'over the 3D view' : 'on the right'} shows the panels as cut, coloured by type. With “2 storeys” or “3 storeys” these are where the bottom edges of the upper walls meet the storey level. On the blocks they appear once the layout check has finished.</li></ul>
      <p>The check searches every possible layout of the panels (exhaustive search by mathematical optimisation). The finger joints at the corners all lean the same way, so, for example, towers at opposite ends of a flat base cannot both be closed exactly.</p>`,
    form: () => { const k = current && presetKey(current.sel), f = k ? builtin(k) : null; return f ? `<h3>${esc(f.code)} ${esc(formName(f))}</h3><p>${esc(formDesc(f))}</p>` : '<p>No description for this form.</p>'; },
    model: () => `<h3>How the earthquake test works</h3>
      <p>Each panel is a <b>structural insulated panel: an EPS (expanded polystyrene) core between two 12 mm OSB skins</b>, modelled as a rigid block. The panels are <b>neither glued nor screwed; they are simply put together by hand</b>. They push on each other only where their finger joints touch, and friction resists sliding (nothing resists pulling apart). The hand-made joints have <b>play</b>, and EPS that is pressed hard <b>crushes</b> for good. A standard earthquake motion, scaled to the chosen intensity, is applied to the ground, and the motion of every panel is computed in steps of about 0.00006 s – the discrete element method used for the seismic analysis of masonry and block structures.</p>
      <h4>Values used</h4><table>
      <tr><td>Make-up and weight</td><td>12 mm OSB + 96 mm EPS + 12 mm OSB (120 mm). OSB 640 kg/m³ (measured mean of 12 mm JAS structural panels: 639), EPS 20 kg/m³; about 144 kg/m³ overall (some 30 kg for a notched 880×2400 panel)</td></tr>
      <tr><td>Panel-to-panel friction</td><td>0.40 at rest, 0.30 once sliding (OSB and EPS faces; wood-based materials are 0.25–0.5 at rest, and 0.6–0.9 of that once sliding)</td></tr>
      <tr><td>Friction against the ground</td><td>0.40 (timber on concrete, EN 1995-2). “Anchored” means the form cannot slide, though it can still lift</td></tr>
      <tr><td>Contact stiffness</td><td>Where a panel <b>face</b> is pressed, OSB and EPS compress in series: soft, about 5×10⁷ N/m per m² (EPS modulus about 5 N/mm² over 0.096 m). Where panel <b>edges</b> push on each other, the two OSB skins carry the load: stiff, about 3×10⁹ N/m per m² (OSB in-plane modulus 3,500 N/mm², EN 12369-1)</td></tr>
      <tr><td>EPS crushing</td><td>EPS 100: 0.10 N/mm² at 10 % compression (EN 13163). It yields at 0.85 of that and hardens slowly as it is crushed. The OSB skin spreads a load, so the crushed area is taken as 1.2 × the contact area</td></tr>
      <tr><td>Joint play</td><td>Default 0.5 mm per face (1 mm in total) for hand-cut joints; switchable to 0 mm (tight fit) on the right panel. Without screws, even small play lets unsupported horizontal panels slip down, whereas tight fit or screws change the response</td></tr>
      <tr><td>Screws, glue</td><td>No glue. Default has no screws (contact and friction only); switchable to 1 screw per touching pair on the right panel</td></tr>
      <tr><td>Impact bounce</td><td>Almost none (coefficient of restitution about 0.16)</td></tr></table>
      <h4>Checks against known results</h4><table>
      <tr><th>Check</th><th>Theory / published</th><th>This model</th></tr>
      <tr><td>Box sliding on a shaking floor (Newmark)</td><td>8.8 mm</td><td>8.9 mm</td></tr>
      <tr><td>Ground acceleration that starts to lift a standing panel (120 thick, 2400 tall)</td><td>0.050 g</td><td>0.052 g</td></tr>
      <tr><td>Time for a tilted block to fall back after release (Housner)</td><td>0.387 s</td><td>0.385 s</td></tr>
      <tr><td>Share of rocking speed kept after an impact (Housner)</td><td>0.85</td><td>0.87</td></tr>
      <tr><td>Intensity calculation (JMA method) checked on four real records</td><td>6.4 / 6.0 / 6.2 / 6.2</td><td>6.4 / 6.0 / 6.2 / 6.2</td></tr>
      <tr><td>One third of the time step (cube, intensity 7)</td><td>—</td><td>Same result</td></tr></table>
      <h4>What this model cannot tell you</h4><ul>
      <li>The real play in the joints – the results depend strongly on it. Screws or supporting timbers would change the results a lot; they are not included here.</li>
      <li>Bending and shear of the panels themselves, delamination of the OSB skins, creep of the EPS (slow long-term compression), moisture effects, and amplification of shaking by the soil.</li>
      <li>How the form falls once a joint is more than halfway out. The motion is computed to the end of the shaking, but new collisions are handled with simplified box contacts, so it is only indicative.</li>
      <li>Rocking can change with tiny differences in conditions, so read neighbouring intensities together. Real earthquakes of the same intensity also shake in different ways.</li>
      <li>No shaking-table test on a model or full-size panels has been done yet. Before anything is built, a structural engineer should check the design and it should be tested.</li></ul>`,
    records: () => `<h3>The ground motion</h3><p>Rather than a record of a particular earthquake, the test uses one standard ground motion of the kind used in seismic design.</p><ul>
      <li>Its strength at each period (acceleration response spectrum) follows the shape of the design spectrum in the Japanese building code (MOC Notification No. 1461, 2000), within 15%.</li>
      <li>Three independent components at once: two horizontal (X and Y) and vertical. It lasts 30 s: building up over 3 s, strong until 15 s, then dying away.</li>
      <li>Vertical: the Japanese code has no vertical design spectrum, so the vertical component follows the shape of the Eurocode 8 vertical spectrum (EN 1998-1 3.2.2.3, Type 1), which is richer in short periods, at 2/3 of the horizontal level (the ratio customary in Japanese practice; recorded peak vertical accelerations are typically 1/2 to 2/3 of the horizontal). Its peak acceleration is about 0.65 of the horizontal.</li>
      <li>The motion is scaled up or down uniformly so that its intensity, computed with the JMA’s official method, sits in the middle of the chosen intensity class.</li></ul>
      <p>Real earthquakes of the same intensity shake differently – in period and duration – and give different results. This standard motion removes those differences so that forms can be compared by intensity alone.</p>`,

    shindo: () => `<h3>About seismic intensity</h3><p>Seismic intensity (shindo) describes how strongly the ground shook at a particular place, on the Japan Meteorological Agency (JMA) scale. Here, the standard ground motion is scaled up or down uniformly until its intensity, computed with the JMA’s official method, sits in the middle of each class.</p><table>
      <tr><th>JMA intensity</th><th>Instrumental range</th><th>Value used</th></tr>
      <tr><td>5 Lower</td><td>4.5–5.0</td><td>4.75</td></tr><tr><td>5 Upper</td><td>5.0–5.5</td><td>5.25</td></tr><tr><td>6 Lower</td><td>5.5–6.0</td><td>5.75</td></tr><tr><td>6 Upper</td><td>6.0–6.5</td><td>6.25</td></tr><tr><td>7</td><td>6.5 and above</td><td>6.75</td></tr></table>
      <p><b>Why not magnitude?</b> Magnitude measures the size of the earthquake itself. How hard a building is shaken depends heavily on its distance from the source and on the ground beneath it – the same M7.3 can mean intensity 7 near the fault and 4 far away. To rate a structure, the intensity of shaking at its site is the right measure.</p>`,
    press: () => `<h3>Peak pressure on the EPS core</h3><p>Where a panel <b>face</b> is pressed by its neighbour, the largest contact force divided by the contact area. A pressed face loads the EPS under its OSB skin. When a panel tilts, the force concentrates on a small area at its corner, so this value rises.</p><p>The 0.10 N/mm² limit is the stress at which EPS 100 (EN 13163) is compressed by 10 %. Near it the EPS starts to crush, and it does not recover. The crushed depth is shown too; more than 5 mm counts as damage.</p><p>Places where walls or upper floors bear on a panel face (under a wall standing on a floor, for example) are the weak point of structural insulated panels. On site, timber blocking is usually fitted there.</p>`,
    hang: () => `<h3>Friction-held panels and settling</h3><p>The number of horizontal panels with no chain of panels (or ground) supporting them from below. They are ceilings or the undersides of overhangs, held in place only by friction against the fingers on either side.</p><p>Without glue, whether such a panel stays put depends strongly on how tightly the joints fit and on the screws. The model gives every joint face 0.5 mm of play and no screws. On site, fix these panels securely with screws or supporting timbers, and check after assembly that they do not sag.</p><p>“Settling under self-weight” is the largest slip between neighbouring panels caused by the form’s own weight alone, right after assembly. The earthquake results (max slip and slip left after shaking) show what the shaking adds on top. Whether a joint has come out (the collapse check) uses the two together.</p>`,
    grades: () => `<h3>How damage is graded</h3><table>
      <tr><th>Mark</th><th>Grade</th><th>Criterion</th></tr>
      <tr><td style="color:#73c575">○</td><td>No damage</td><td>Slip between neighbouring panels caused by the shaking stays under 2 mm (and uplift from the ground under 5 mm)</td></tr>
      <tr><td style="color:#a9c95a">△</td><td>Minor</td><td>Slip under 10 mm, and less than 5 mm left after the shaking</td></tr>
      <tr><td style="color:#e59a24">▲</td><td>Damaged</td><td>Clear slip or uplift, or EPS crushed by more than 5 mm, but no joint comes out</td></tr>
      <tr><td style="color:#eb4721">×</td><td>Risk of collapse</td><td>Total slip (including settling) exceeds half the panel thickness, i.e. half the finger depth – a joint has started to come out</td></tr></table>
      <p>Sliding of the whole form across the ground does not separate any panels, so it is not part of the grade; it is shown separately as “Sliding of the whole form”.</p>
      <p>The basic forms in the gallery are precomputed for a 880×2400×120 panel, panel friction 0.40, resting on the ground (friction 0.4), and direction 0°. With other settings, or for forms you build, “Play simulation” computes the result on the spot.</p>`,
    friction: () => `<h3>Panel-to-panel friction</h3><p>The ratio of the sideways force needed to start panels sliding to the force pressing them together. Between OSB surfaces and cut EPS faces it is about 0.3–0.5, depending on the surface and on moisture. Once sliding, the model uses 0.75 of this value.</p>`,
    static: () => `<h3>Limit under a slowly applied push (simplified)</h3><p>A quick check that replaces the earthquake by a sideways force growing slowly and steadily, and finds the force at which panels start to move (shown as a fraction of the form’s weight).</p><p>This method is free to assume convenient clamping forces between panels, so it overrates forms that have panels held only by friction. Real earthquakes also reverse direction within fractions of a second, so going slightly beyond this value does not necessarily bring a form down. Use the simulation results above for judgements. “As JMA intensity” is the intensity at which the standard motion’s peak acceleration reaches this value.</p><p>The gallery forms are precomputed. For your own forms, press Analyse: this computer’s CPU then works out every friction, ground and direction case together with the shaking at intensities 5 Lower to 7, after which any change of the settings shows its result at once.</p>`,
    order: () => `<h3>Assembly sequence</h3><p>The order follows one fixed site rule, applied <b>mechanically</b> and the same way for every form:</p><ol>
      <li><b>Floor:</b> all floor panels of the tier go in first.</li>
      <li><b>Walls:</b> then the walls of the tier, from the bottom up; at each height, <b>corner walls (those locking into a wall at right angles) first</b>.</li>
      <li><b>Ceiling:</b> only when every wall of the tier is in, the ceiling (which is also the floor of the tier above).</li>
      <li>Repeat tier by tier from the bottom.</li>
      <li><b>At every step, the next panel is the one that interlocks with the most faces of what is already built</b> (ties: the one with the most faces overall, then the one nearest the previous panel).</li></ol>
      <p>Tiers are separated at the heights where horizontal panels sit. The label under the slider gives each panel's role (tier n floor, wall or ceiling) and how it goes in.</p>
      <p><b>Warnings:</b> the fingers interlock vertically where walls meet at a corner, and horizontally where a wall meets a floor. So in this order some panels cannot go in by one straight move (none in the cube; a few to a few dozen in other forms). They are marked “cannot go in by one straight move” and need a little extra handling, such as lifting or shifting a neighbouring panel slightly. Panels with nothing directly beneath them are marked as needing temporary shoring.</p>`,
  };
  const HELP_ORDER_JA = () => `<h3>組み立て順</h3><p>実際に現場で組むことを想定し、次の決まりで<b>機械的に</b>順番を決めています。どの形でも同じ決まりです。</p><ol>
      <li><b>床：</b>その層の床を、すべて最初に置く</li>
      <li><b>壁：</b>その層の壁を、下から順に置く。同じ高さでは、<b>角になる壁（直交する壁とかみ合う壁）を先に</b>置く</li>
      <li><b>天井：</b>その層の壁をすべて組み終えてから、天井を置く（天井は上の層の床を兼ねる）</li>
      <li>これを下の層から順に繰り返す</li>
      <li><b>すべての工程で、すでに組んだパネルと噛み合う面が多いものから置く</b>（同じ数なら、形全体で噛み合う面が多いもの、さらに直前のパネルに近いもの）</li></ol>
      <p>層は、水平パネルのある高さで区切っています。スライダーの下に、各パネルの役割（○層目の床・壁・天井）と入れ方を表示します。</p>
      <p><b>注意の表示：</b>ほぞは、壁どうしの角では上下に、壁と床の間では水平に交互にかみ合います。そのため、この順番では、1方向にまっすぐ動かすだけでは入らないパネルがあります（立方体は0枚、ほかの形は数枚〜数十枚）。そのパネルには「まっすぐには差し込めない」と表示します。隣のパネルを少し浮かせる・ずらすなどの工夫が必要です。真下に支えがないパネルには「仮の支えが必要」と表示します。</p>`;
  // the design edition has no earthquake simulation, and modules can be moved
  const DESIGN_HELP = {
    create: () => T(`<h3>つくるの使い方</h3><ul>
      <li><b>置く：</b>ブロックの種類を選び、地面かブロックの面を${TOUCH ? 'タップ' : 'クリック'}します。</li>
      <li><b>動かす：</b>置いたモジュールを長押しすると持ち上がります。そのまま動かして、置きたい所で${TOUCH ? '指' : 'ボタン'}を離します。ほかのモジュールの上にも横にも置けます。1回で置いたかたまりが1つのモジュールです。${TOUCH ? '動かしている途中で2本目の指を触れると取り消せます。' : 'Escキーで取り消せます。<br>選んでいるブロックのボタンをもう一度押すと選択が外れ、置いたブロックを動かすだけになります。ブロックの上からそのままドラッグすると動きます（長押しは要りません）。クリックで持ち上げ、動かして、もう一度クリックで置くこともできます。トラックパッドの「タップでクリック」や「3本指のドラッグ」でも使えます。ブロックのボタンを押すと、置く操作に戻ります。'}</li>
      <li><b>取る：</b>${TOUCH ? '「取る」を押してから、取りたい所をタップします。もう一度「取る」かブロックの種類を押すと、置く操作に戻ります。' : '取りたい所を右クリックします（Alt＋クリックでも同じです）。'}</li>
      <li><b>リセット：</b>ブロックをすべて消して、何もない地面からやり直します。「戻る」で元に戻せます。保存した形は消えません。</li>
      <li><b>見る：</b>${TOUCH ? '1本指でなぞると回転、2本指で拡大・縮小と移動です。' : '右ドラッグで回転、Shift＋右ドラッグで移動、ホイールで拡大・縮小です。トラックパッドは、2本指で上下になぞるかピンチで拡大・縮小、左右になぞると回転します。'}</li>
      <li><b>向きを変える：</b>3×3×1は「板の向き」で 水平・縦（X）・縦（Y）、3×1×1は「棒の向き」で X・Y・縦 を切り替えます。${TOUCH ? '' : 'どちらもRキーでも切り替えられます。数字キー <b>1〜3</b> でブロックの種類を選べます。'}</li>
      <li>3マス以上の高さに積むと「階の分け方」が出ます。「吹き抜け」は背の高い1つの部屋、「2階建」「3階建」は3マスごとに床を入れた形です。床は下の階の天井を兼ねます。</li>
      <li>青くなったら「パネルを割り付ける」で、パネルの並べ方を表示します。パネルが重なる所は、垂直の面で切り分け、2枚とも削ります。3Dの上の「新しいパネル」に、必要な型の図面と寸法が出ます。</li>
      <li>「DXF」で、表示中の形を実寸（mm）で書き出せます。</li><li><b>3Dだけ表示：</b>3D画面の隅の「全画面表示」を押すと、3Dのほかは「戻る」「進む」「リセット」「視点リセット」だけになります。置く・動かす・回す操作は同じです。もう一度押すと元の画面に戻ります。</li><li><b>地面：</b>細い線が1マス、色の切り替わりが3マスです。赤い線がX方向、緑の線がY方向です。</li></ul>`, `<h3>How to use Build</h3><ul>
      <li><b>Place:</b> choose a block, then ${TOUCH ? 'tap' : 'click'} the ground or the face of a block.</li>
      <li><b>Move:</b> press and hold a module to lift it, drag it, and ${TOUCH ? 'lift your finger' : 'release'} where you want it: on top of other modules or beside them. What you put down in one go is one module. ${TOUCH ? 'Touch with a second finger to cancel.' : 'Esc cancels.<br>Press the button of the chosen block again to let go of it: blocks are then only moved. Drag a block straight away, no need to hold first, or click to lift it, move, and click again to put it down. This also works with tap to click and three-finger drag on a trackpad. Press a block button to place again.'}</li>
      <li><b>Remove:</b> ${TOUCH ? 'press “Remove”, then tap. Press “Remove” again, or a block, to go back to placing.' : 'right-click (or Alt+click).'}</li>
      <li><b>Reset:</b> clears all blocks so you can start again. Undo brings them back, and saved forms stay.</li>
      <li><b>Look around:</b> ${TOUCH ? 'one finger orbits, two fingers zoom and pan.' : 'right-drag orbits, Shift+right-drag pans, the wheel zooms. On a trackpad, pinch or swipe up/down with two fingers to zoom, sideways to orbit.'}</li>
      <li><b>Turn:</b> “Slab direction” lays the 3×3×1 block flat or stands it along X or Y; “Bar direction” points the 3×1×1 block.${TOUCH ? '' : ' R turns both. Keys <b>1–3</b> choose the block.'}</li>
      <li>From three cells up, “Storeys” appears: one tall room, or a floor every 3 cells. That floor is also the ceiling below.</li>
      <li>When the blocks turn blue, “Lay out panels” shows how the panels fit. Where panels overlap, upright planes divide the overlap and both are trimmed; “New panels” over the 3D view opens the drawings.</li>
      <li>“DXF” exports the shown form full size (mm).</li><li><b>3D view only:</b> press “Full screen” in the corner of the 3D view. Only the 3D view with Undo, Redo, Reset and Reset view stays; placing, moving and turning work as before. Press it again to return.</li><li><b>Ground:</b> a thin line marks one cell, a change of tone three cells. The red line is the X direction, the green line the Y direction.</li></ul>`),
    remove: () => T(`<h3>パネルを外す</h3><ul>
      <li>オンにして、外したいパネルを${TOUCH ? 'タップ' : 'クリック'}すると、1枚ずつ外せます。「戻る」で1枚ずつ戻せます。</li>
      <li>オフにすると、形を${TOUCH ? 'タップ' : 'クリック'}してブロック表示に戻れます。</li>
      <li>地面に接しているパネルをすべて外すことはできません。</li>
      <li>保存すると、外した状態も記録されます。</li></ul>`, `<h3>Taking panels out</h3><ul>
      <li>Turn this on and ${TOUCH ? 'tap' : 'click'} panels to take them out one by one. “Undo” puts them back.</li>
      <li>Turn it off, then ${TOUCH ? 'tap' : 'click'} the form to go back to blocks.</li>
      <li>You cannot take out every panel that touches the ground.</li>
      <li>Saving keeps the panels taken out.</li></ul>`),
  };
  let helpFor = null;
  function openHelp(btn) {
    const HL = LANG === 'en' ? HELP_EN : HELP, key = btn.dataset.help;
    const f = key === 'order' ? (LANG === 'en' ? HELP_EN.order : HELP_ORDER_JA)
      : key === 'model' ? () => `<p class="help-now">${esc(shindoInfo.textContent)}</p>` + HL.model() + HL.shindo() + HL.records() + HL.grades()
      : DESIGN && DESIGN_HELP[key] ? DESIGN_HELP[key] : HL[key];
    if (!f) return;
    if (helpFor === btn && !helpPop.hidden) { closeHelp(); return; }
    helpBody.innerHTML = f(); helpPop.hidden = false; helpFor = btn; btn.setAttribute('aria-expanded', 'true');
    const r = btn.getBoundingClientRect(), W = helpPop.offsetWidth, H = helpPop.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    let x = r.left - W - 10; if (x < 12) x = Math.min(vw - W - 12, r.right + 10); if (x < 12) x = 12;
    let y = Math.min(vh - H - 12, Math.max(12, r.top - 20));
    helpPop.style.left = x + 'px'; helpPop.style.top = y + 'px';
  }
  function closeHelp() { helpPop.hidden = true; if (helpFor) helpFor.setAttribute('aria-expanded', 'false'); helpFor = null; }
  document.addEventListener('click', e => { const b = e.target.closest('.help-btn'); if (b) { e.preventDefault(); e.stopPropagation(); openHelp(b); } else if (!helpPop.hidden && !helpPop.contains(e.target)) closeHelp(); }, true);
  $('helpClose').addEventListener('click', closeHelp);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeHelp(); });

  // ------------------------------------------------------------------ language
  const langBtn = $('langBtn');
  function setLang(l) {
    LANG = l; try { localStorage.setItem('fithouse.lang', l); } catch (e) { /* ignore */ }
    window.FH_I18N.apply(l);
    langBtn.textContent = l === 'en' ? '日本語' : 'EN';
    snapBtn.textContent = snapLabel(); addBodyBtn.textContent = addBodyLabel();
    updateBrushLabels(); updateSaveBtn(); updateTileBtn(); updateRemoveUI(); closeHelp();
    { const pp = metric.panel; panelBtnText.textContent = T('パネル ', 'Panel ') + `${fmtD(pp[0])}×${fmtD(pp[1])}×${fmtD(pp[2])}`; }
    if (state.mode === 'gallery') { leftPanelTitle.textContent = T('形のギャラリー', 'Form gallery'); stageHint.textContent = T('右ドラッグで回転 · Shift＋右ドラッグで移動 · ホイールで拡大', 'Right-drag to orbit · Shift+right-drag to pan · wheel to zoom'); buildGallery(); if (current && current.sel) { const f = Store.get(current.sel.owner, current.sel.id); if (f) current.title = formTitle(f); } }
    else { if (current && !custom.name && /^(オリジナル形状|Custom form)$/.test(current.title || '')) current.title = T('オリジナル形状', 'Custom form');
      leftPanelTitle.textContent = custom.id ? T('形を編集', 'Edit form') : T('自分でつくる', 'Build your own'); leftPanelBadge.hidden = true; stageHint.textContent = T('クリックで積む · 右クリックで取る · 右ドラッグで回転 · Shift＋右ドラッグで移動 · ホイールで拡大', 'Click to add · right-click to remove · Right-drag to orbit · Shift+right-drag to pan · wheel to zoom'); refreshCreateStatus(); }
    if (!panelPop.hidden) showPanelInfo();
    drawChart(); quakeStatusText(); updateUI();
  }
  langBtn.addEventListener('click', () => setLang(LANG === 'en' ? 'ja' : 'en'));

  // ------------------------------------------------------------------ boot
  const safeHash = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch (e) { return ''; } };
  try { const p = JSON.parse(localStorage.getItem('fithouse.panel') || 'null'); if (p && p.a > p.t * 1.2 && p.t >= 20 && p.t <= 400) { state.panel = p; metric = FH.Metric(p.a, p.t); } } catch (e) { /* default */ }
  { const pp = metric.panel; panelBtnText.textContent = T('パネル ', 'Panel ') + `${fmtD(pp[0])}×${fmtD(pp[1])}×${fmtD(pp[2])}`; }
  initThree();
  // always bring the fixed page text in line with LANG (it may have been left in the other language)
  window.FH_I18N.apply(LANG); langBtn.textContent = LANG === 'en' ? '日本語' : 'EN'; snapBtn.textContent = snapLabel(); addBodyBtn.textContent = addBodyLabel(); updateBrushLabels();
  let pendingHash = safeHash();
  Store.onChange(() => {
    if (state.mode !== 'gallery') { updateSaveBtn(); return; }
    buildGallery();
    if (pendingHash) { const f = Store.list().find(x => x.data.preset === pendingHash || x.id === pendingHash || (x.data.name || '').startsWith(pendingHash + ' ')); if (f) { pendingHash = ''; selectForm({ kind: 'saved', id: f.id, owner: f.owner }); return; } }
    if (!state.sel || !Store.get(state.sel.owner, state.sel.id)) selectForm(firstForm());
  });
  buildGallery();
  const hash = safeHash();
  if (DESIGN) { if (!hash || hash.startsWith('create')) enterCreate(false); else enterGallery(); }      // opens on Build; a link to a form (#S4) opens that form
  else selectForm(firstForm());
  Store.init();
  if (hash.startsWith('create')) { enterCreate(false); if (hash === 'create-tile') runTiling().then(updateSaveBtn); }
})();
