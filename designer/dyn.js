/* FitHouse dynamics — time-history response of unglued sandwich panels (OSB skins + EPS core) to earthquake ground motion.
   Method: 3D discrete element method for rigid blocks (Cundall & Strack 1979; as in 3DEC, Lemos 2007).
   - every panel is a separate rigid body (mass and full inertia tensor from its real geometry, wood density rho)
   - panels touch only where their faces meet (finger joints): unilateral contact springs (no tension = no glue)
     at the corners of every contact patch, Coulomb friction with static/kinetic coefficients
   - ground: rigid plane moving with the recorded acceleration (applied as inertial force in the ground frame)
   - explicit time integration (semi-implicit Euler, quaternion rotations, full Euler equations)
   Units: m, kg, s, N.  Works in the page, in a Web Worker and in Node. */
(function (root) {
  'use strict';
  const FH = root.FH || (typeof require === 'function' ? require('./engine.js') : null);

  // Panel: structural insulated sandwich — OSB skins on both faces, EPS core (as built by hand, few screws, joints with play).
  const MAT = {
    tO: 0.012,         // m      OSB skin thickness (JAS structural panel 12 mm)
    rhoO: 640,         // kg/m3  OSB (12 mm JAS structural panel, measured mean 639 kg/m3)
    rhoE: 20,          // kg/m3  EPS core (EPS 100 class)
    EO: 3.5e9,         // Pa     OSB in-plane compression modulus (EN 12369-1 OSB/3: 3000-3800 MPa)
    EE: 5.0e6,         // Pa     EPS compression modulus, initial linear range (EPS ~20 kg/m3: about 4-6 MPa)
    fcO: 15e6,         // Pa     OSB in-plane compression strength (EN 12369-1 OSB/3 ~15 MPa)
    sigE: 0.10e6,      // Pa     EPS compressive stress at 10 % strain (EN 13163 EPS 100: CS(10) >= 100 kPa)
    // EPS in compression: yields at about 0.85 x CS(10), then hardens slowly (about +1.5 x CS(10) per unit strain);
    // the 12 mm OSB skin spreads a bearing load at ~45 deg, so the EPS under it sees ~1.2 x the contact area
    epsYield: 0.85, epsHard: 1.5, spread: 1.2,
    clear: 0.0005,     // m      play at every panel-to-panel contact face (hand-cut, hand-assembled joints: 0.5 mm per face, 1 mm in total)
    // no screws (user, 2026-12-15): panels held only by contact and friction. Set screwsPerPair to 1 for one wood screw (d ~4.2 mm) per touching pair
    screwsPerPair: 0,
    kScrew: 1.8e6,     // N/m    slip modulus of one screw in OSB (EN 1995-1-1: Kser = rho^1.5 d^0.8 / 30, rho 640, d 4.2)
    RaxScrew: 400,     // N      withdrawal capacity (thread in a 12 mm OSB skin, EPS behind it holds nothing)
    RvScrew: 800,      // N      lateral capacity (single shear through a 12 mm OSB skin)
    // screwed joints in OSB are ductile: the load stays at capacity while the screw bends / the skin bears; the screw
    // is counted as gone once it has slipped this far (shear) or pulled out this far (axial)
    duScrewV: 0.015,   // m
    duScrewAx: 0.005,  // m
  };
  const DEF = {
    rho: null,         // kg/m3  effective uniform density of the sandwich (computed from MAT and the panel thickness)
    kn: 3.0e9,         // Pa/m  uniform contact stiffness (used only by the validation tests that build their own models)
    ksRatio: 0.5,      // shear / normal stiffness
    xi: 0.5,           // contact damping ratio (normal restitution ~0.16)
    mu: 0.4,           // panel-panel static friction
    kinRatio: 0.75,    // kinetic / static friction (wood: 0.6-0.9)
    muG: 0.4,          // ground static friction (timber-concrete, EN 1995-2: 0.4)
    g: 9.80665
  };

  const MODEL_VER = 'v6-floor-slip';   // v5: vertical component (2026-12-16); v6: floors do not take the slip of panels standing on them

  // ------------------------------------------------------------------ model
  function buildModel(parts, M, opt) {
    opt = Object.assign({}, DEF, opt || {});
    const mat = Object.assign({}, MAT, opt.mat || {});
    const tP = M.t / 1000, tOSB = Math.min(tP, 2 * mat.tO), tE = Math.max(0.001, tP - tOSB), fO = tOSB / tP;
    if (opt.rho == null) opt.rho = (tOSB * mat.rhoO + Math.max(0, tP - tOSB) * mat.rhoE) / tP;
    const cm = FH.contactModel(parts, M, opt.sub || 0);
    const n = parts.length;
    const nAx = parts.map(p => { const u = p.slice(0, 3), v = p.slice(3, 6); const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; return w[0] ? 0 : w[1] ? 1 : 2; });
    const mass = new Float64Array(n), com = new Float64Array(3 * n), I0 = new Float64Array(9 * n), I0inv = new Float64Array(9 * n);
    let zmin = 1e9;
    parts.forEach((p, i) => {
      const o = FH.partOff(p); let m = 0; const S = [0, 0, 0], J = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (const c of FH.partCells(p)) {
        const lo = [0, 1, 2].map(k => FH.realX(M, c[k], o[k]) / 1000), hi = [0, 1, 2].map(k => FH.realX(M, c[k] + 1, o[k]) / 1000);
        if (lo[2] < zmin) zmin = lo[2];
        const dm = opt.rho * (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]); m += dm;
        const cc = [0, 1, 2].map(k => (lo[k] + hi[k]) / 2), sq = [0, 1, 2].map(k => (lo[k] * lo[k] + lo[k] * hi[k] + hi[k] * hi[k]) / 3);
        for (let k = 0; k < 3; k++) S[k] += dm * cc[k];
        for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) J[3 * r + s] += dm * (r === s ? sq[r] : cc[r] * cc[s]);
      }
      const c = S.map(x => x / m); mass[i] = m; com.set(c, 3 * i);
      const tr = J[0] + J[4] + J[8], c2 = c[0] * c[0] + c[1] * c[1] + c[2] * c[2];
      for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) I0[9 * i + 3 * r + s] = (r === s ? tr : 0) - J[3 * r + s] - m * ((r === s ? c2 : 0) - c[r] * c[s]);
      I0inv.set(inv3(I0.subarray(9 * i, 9 * i + 9)), 9 * i);
    });
    const pts = cm.pts, nc = pts.length;
    const ca = new Int32Array(nc), cb = new Int32Array(nc), cax = new Uint8Array(nc), area = new Float64Array(nc);
    const ra = new Float64Array(3 * nc), rb = new Float64Array(3 * nc);
    pts.forEach(([a, b, ax, P, A], k) => {
      ca[k] = a; cb[k] = b; cax[k] = ax; area[k] = A;
      for (let d = 0; d < 3; d++) { ra[3 * k + d] = a < 0 ? P[d] : P[d] - com[3 * a + d]; rb[3 * k + d] = P[d] - com[3 * b + d]; }
    });
    // screws: one per pair of touching panels, at the centre of their contact area; axis = the contact normal
    const pairMap = new Map();
    pts.forEach(([a, b, ax, P, A]) => {
      if (a < 0) return;
      const key = a < b ? a * 100000 + b : b * 100000 + a;
      let e = pairMap.get(key); if (!e) { e = { a, b, ax, P: [0, 0, 0], A: 0 }; pairMap.set(key, e); }
      for (let d = 0; d < 3; d++) e.P[d] += P[d] * A; e.A += A;
    });
    const ns = opt.uniformKn ? 0 : pairMap.size * (mat.screwsPerPair > 0 ? 1 : 0);
    const sa = new Int32Array(ns), sb = new Int32Array(ns), sax = new Uint8Array(ns), sra = new Float64Array(3 * ns), srb = new Float64Array(3 * ns);
    if (ns) [...pairMap.values()].forEach((e, k) => {
      sa[k] = e.a; sb[k] = e.b; sax[k] = e.ax;
      for (let d = 0; d < 3; d++) { const P = e.P[d] / e.A; sra[3 * k + d] = P - com[3 * e.a + d]; srb[3 * k + d] = P - com[3 * e.b + d]; }
    });
    const screws = { n: ns, a: sa, b: sb, ax: sax, ra: sra, rb: srb, k: mat.kScrew * mat.screwsPerPair, Rax: mat.RaxScrew * mat.screwsPerPair, Rv: mat.RvScrew * mat.screwsPerPair, duV: mat.duScrewV, duAx: mat.duScrewAx };
    const nCon = new Int32Array(n); for (let k = 0; k < nc; k++) { if (ca[k] >= 0) nCon[ca[k]]++; nCon[cb[k]]++; }
    // contact stiffness / damping and a stable time step
    const kN = new Float64Array(nc), kS = new Float64Array(nc), cN = new Float64Array(nc), cS = new Float64Array(nc);
    // contact type -> stiffness per unit area (series compliance of the two sides) and crushing pressure
    //   face side (loaded through the panel thickness): OSB skins + EPS core in series  -> soft, crushes at the EPS strength
    //   edge side (loaded in the panel plane): OSB skins (area share fO) and EPS in parallel over a depth of one thickness
    //   two edges of panels at right angles meet OSB-on-OSB only where the skins cross (share fO^2)
    const cFace = tOSB / (0.1 * mat.EO) + Math.max(0, tP - tOSB) / mat.EE;       // OSB across its plane ~ 1/10 of in-plane
    const cEdge = tP / (fO * mat.EO + (1 - fO) * mat.EE);
    const fyP = new Float64Array(nc), clr = new Float64Array(nc), face = new Uint8Array(nc), kn_a = new Float64Array(nc);
    for (let k = 0; k < nc; k++) {
      const a = ca[k], b = cb[k], ax = cax[k];
      const faceA = a >= 0 && nAx[a] === ax, faceB = nAx[b] === ax;
      let c, fy;
      if (faceA || faceB) { c = (faceA ? cFace : a < 0 ? 0 : cEdge) + (faceB ? cFace : cEdge); fy = mat.sigE * mat.spread; face[k] = 1; }
      else if (a < 0) { c = cEdge; fy = fO * mat.fcO + (1 - fO) * mat.sigE; }
      else if (nAx[a] === nAx[b]) { c = 2 * cEdge; fy = fO * mat.fcO + (1 - fO) * mat.sigE; }
      else { const f2 = fO * fO; c = 2 * tP / (f2 * mat.EO + (1 - f2) * mat.EE); fy = f2 * mat.fcO + (1 - f2) * mat.sigE; }
      kn_a[k] = opt.uniformKn ? opt.kn : 1 / c; fyP[k] = opt.uniformKn ? Infinity : fy; clr[k] = a < 0 || opt.uniformKn ? 0 : mat.clear;
    }
    // per-body 6x6 contact stiffness (neighbours held fixed) -> highest natural frequency -> stable explicit step
    const K6 = new Float64Array(36 * n);
    const addK6 = (body, rv, k0, k1, k2) => {
      if (body < 0) return;
      const ks = [k0, k1, k2];
      for (let d = 0; d < 3; d++) {          // spring along each world axis: normal kN, tangential kS
        const kk = ks[d], e = [0, 0, 0]; e[d] = 1;
        const g = [e[0], e[1], e[2], rv[1] * e[2] - rv[2] * e[1], rv[2] * e[0] - rv[0] * e[2], rv[0] * e[1] - rv[1] * e[0]];
        for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) K6[36 * body + 6 * i + j] += kk * g[i] * g[j];
      }
    };
    for (let k = 0; k < nc; k++) {
      const a = ca[k], b = cb[k];
      const meff = Math.min(a < 0 ? Infinity : mass[a] / nCon[a], mass[b] / nCon[b]);
      kN[k] = kn_a[k] * area[k] * (opt.kScale || 1); kS[k] = kN[k] * opt.ksRatio;   // kScale < 1: softer contacts, longer time step (quick analysis)
      cN[k] = 2 * opt.xi * Math.sqrt(kN[k] * meff); cS[k] = 2 * opt.xi * Math.sqrt(kS[k] * meff);
      const ax = cax[k];
      for (const [body, r] of [[a, ra], [b, rb]]) {
        if (body < 0) continue;
        addK6(body, [r[3 * k], r[3 * k + 1], r[3 * k + 2]], ax === 0 ? kN[k] : kS[k], ax === 1 ? kN[k] : kS[k], ax === 2 ? kN[k] : kS[k]);
      }
    }
    for (let s = 0; s < ns; s++) {
      addK6(sa[s], [sra[3 * s], sra[3 * s + 1], sra[3 * s + 2]], screws.k, screws.k, screws.k);
      addK6(sb[s], [srb[3 * s], srb[3 * s + 1], srb[3 * s + 2]], screws.k, screws.k, screws.k);
    }
    let wmax = 0;
    for (let i = 0; i < n; i++) {
      const Mi = I0inv.subarray(9 * i, 9 * i + 9), K = K6.subarray(36 * i, 36 * i + 36);
      let v = [1, 0.9, 0.8, 0.7, 0.6, 0.5], lam = 0;
      for (let it = 0; it < 80; it++) {
        const Kv = [0, 0, 0, 0, 0, 0];
        for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) Kv[r] += K[6 * r + c] * v[c];
        const w = [Kv[0] / mass[i], Kv[1] / mass[i], Kv[2] / mass[i],
          Mi[0] * Kv[3] + Mi[1] * Kv[4] + Mi[2] * Kv[5], Mi[3] * Kv[3] + Mi[4] * Kv[4] + Mi[5] * Kv[5], Mi[6] * Kv[3] + Mi[7] * Kv[4] + Mi[8] * Kv[5]];
        lam = Math.hypot(...w); if (!lam) break; v = w.map(x => x / lam);
      }
      wmax = Math.max(wmax, Math.sqrt(lam));
    }
    const dtCrit = 2 / wmax * (Math.sqrt(1 + opt.xi * opt.xi) - opt.xi);
    const dt = (opt.dtFactor || 0.5) * dtCrit;
    // ---- collisions that were not there at the start (a panel that comes loose and falls onto another one or the
    //      ground). Each panel's core (its box without the finger rows) carries 16 sample points; a point that enters
    //      another panel's core, or goes below the ground, is pushed out by a penalty spring with friction.
    //      Pairs already touching, or closer than 20 mm at the start, are left to the joint contacts above.
    const tM = M.t / 1000, boxC = new Float64Array(3 * n), boxH = new Float64Array(3 * n), spts = new Float64Array(48 * n);
    parts.forEach((p, i) => {
      const o = FH.partOff(p), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (const c of FH.partCells(p)) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], FH.realX(M, c[k], o[k]) / 1000); hi[k] = Math.max(hi[k], FH.realX(M, c[k] + 1, o[k]) / 1000); }
      for (let k = 0; k < 3; k++) { if (k !== nAx[i]) { lo[k] += tM; hi[k] -= tM; } boxC[3 * i + k] = (lo[k] + hi[k]) / 2 - com[3 * i + k]; boxH[3 * i + k] = (hi[k] - lo[k]) / 2; }
      const L = [0, 1, 2].filter(k => k !== nAx[i]).sort((a, b) => boxH[3 * i + b] - boxH[3 * i + a])[0];   // long in-plane axis
      let m = 0;
      for (const s0 of [-1, 1]) for (const s1 of [-1, 1]) for (const f of [-1, -1 / 3, 1 / 3, 1]) {
        const others = [0, 1, 2].filter(k => k !== L), pt = [0, 0, 0];
        pt[L] = f * boxH[3 * i + L]; pt[others[0]] = s0 * boxH[3 * i + others[0]]; pt[others[1]] = s1 * boxH[3 * i + others[1]];
        for (let k = 0; k < 3; k++) spts[48 * i + 3 * m + k] = boxC[3 * i + k] + pt[k];
        m++;
      }
    });
    const nbr = new Set(); for (let k = 0; k < nc; k++) if (ca[k] >= 0) nbr.add(Math.min(ca[k], cb[k]) * 65536 + Math.max(ca[k], cb[k]));
    const onGround = new Uint8Array(n); for (let k = 0; k < nc; k++) if (ca[k] < 0) onGround[cb[k]] = 1;
    const skipGroundPt = new Uint8Array(16 * n);
    for (let i = 0; i < n; i++) {
      if (!onGround[i]) continue;
      for (let m = 0; m < 16; m++) {
        const pz0 = com[3 * i + 2] + spts[48 * i + 3 * m + 2];
        if (pz0 <= zmin + Math.min(0.01, tM * 0.5)) skipGroundPt[16 * i + m] = 1;
      }
    }
    const excl = new Set(nbr), gapMin = 0.02;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      let sep = 0;
      for (let k = 0; k < 3; k++) { const d = Math.abs(com[3 * a + k] + boxC[3 * a + k] - com[3 * b + k] - boxC[3 * b + k]) - boxH[3 * a + k] - boxH[3 * b + k]; if (d > sep) sep = d; }
      if (sep < gapMin) excl.add(a * 65536 + b);
    }
    // stiffness of one sample point: the panel face (EPS through the thickness) over 1/16 of the core face, limited
    // so that the step stays stable even when all 16 points of the lightest panel are engaged
    let mMin = Infinity; for (let i = 0; i < n; i++) mMin = Math.min(mMin, mass[i]);
    const coreArea = n ? 4 * Math.max(...Array.from({ length: n }, (_, i) => { const h = [boxH[3 * i], boxH[3 * i + 1], boxH[3 * i + 2]].sort((a, b) => b - a); return h[0] * h[1]; })) : 1;
    let kPt = (opt.uniformKn ? opt.kn : 1 / cFace) * coreArea / 16;
    const wPt = 2 * (Math.sqrt(1 + opt.xi * opt.xi) - opt.xi) / (dt / 0.35);
    kPt = Math.min(kPt, wPt * wPt * mMin / 16);
    // floor panels: horizontal panels lying on the ground. Joint slip next to them is shown on the panel that moved
    // (the wall or the other panel), not on the floor, which stays on the ground (see simulate: maxRel)
    const floor = new Uint8Array(n); for (let i = 0; i < n; i++) floor[i] = onGround[i] && nAx[i] === 2 ? 1 : 0;
    const coll = { boxC, boxH, spts, excl, onGround, skipGroundPt, k: kPt, c: 2 * opt.xi * Math.sqrt(kPt * mMin / 4), ks: kPt * opt.ksRatio };
    return { n, nc, mass, com, I0, I0inv, ca, cb, cax, area, ra, rb, kN, kS, cN, cS, fy: fyP, clr, face, mat, tE, screws, zg: zmin, dt, dtCrit, opt, t: M.t / 1000, coll, floor };
  }

  function inv3(m) {
    const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
    const det = a * A + b * B + c * C;
    return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
  }
  function minEig(m) {   // smallest eigenvalue of a symmetric 3x3 (inverse power iteration)
    const inv = inv3(m); let v = [1, 0.7, 0.3], l = 0;
    for (let it = 0; it < 60; it++) {
      const w = [inv[0] * v[0] + inv[1] * v[1] + inv[2] * v[2], inv[3] * v[0] + inv[4] * v[1] + inv[5] * v[2], inv[6] * v[0] + inv[7] * v[1] + inv[8] * v[2]];
      l = Math.hypot(w[0], w[1], w[2]); v = w.map(x => x / l);
    }
    return 1 / l;
  }

  // ------------------------------------------------------------------ simulation
  // ground(t) -> [ax, ay, az] ground acceleration (m/s2) at time t (s)
  function simulate(model, ground, dur, opts) {
    opts = opts || {};
    const { n, nc, mass, com, I0, I0inv, ca, cb, cax, ra, rb, kN, kS, cN, cS, zg, opt } = model;
    const fyA = model.fy, clr = model.clr, face = model.face, floorP = model.floor;
    const dp = new Float64Array(nc);              // permanent crushing at each contact point (m)
    let maxCrush = 0;
    const SC = model.screws || { n: 0 }, scDead = new Uint8Array(SC.n || 0), scP = new Float64Array(4 * (SC.n || 0)); let screwsBroken = 0;   // plastic slip: shear xyz, axial
    const dt = opts.dt || model.dt, g = opt.g;
    const mus = opt.mu, muk = opt.mu * opt.kinRatio, musG = opts.muG != null ? opts.muG : opt.muG, mukG = musG * opt.kinRatio;
    const x = Float64Array.from(com), q = new Float64Array(4 * n), v = new Float64Array(3 * n), w = new Float64Array(3 * n);
    for (let i = 0; i < n; i++) q[4 * i] = 1;
    if (opts.init) opts.init(x, q, v, w);
    const R = new Float64Array(9 * n), F = new Float64Array(3 * n), T = new Float64Array(3 * n);
    const fs = new Float64Array(3 * nc), slide = new Uint8Array(nc);
    const fn = new Float64Array(nc);
    const maxRel = new Float64Array(n);           // max relative displacement at the joints of each panel during the shaking (m)
    const relK = opts.contactRel ? new Float64Array(nc) : null;   // diagnostics: per contact point
    const d0 = new Float64Array(3 * nc);          // joint offsets when the shaking starts (after settling under self weight)
    let based = false, maxSettle = 0;
    let maxJoint = 0, maxSlide = 0, maxUplift = 0, maxPress = 0, tCollapse = -1, jointLim = opts.jointLimit || model.t / 2;
    // the damage summary is taken until `afterCollapse` s after a joint comes out; with opts.runToEnd the motion is
    // computed on to the end of the record (for playback), but the summary stays as it was at that moment
    const afterCollapse = opts.afterCollapse != null ? opts.afterCollapse : 1.0;
    let frozen = false, resFrozen = -1;
    const CO = opts.collisions === false ? null : model.coll;
    const cand = [], cShear = new Map();               // candidate pairs (a, b) from the broad phase; friction springs of active points
    let vmax = 0;
    const frames = [], fps = opts.fps || 25, settle = opts.settle != null ? opts.settle : 1.0;
    const nSteps = Math.ceil((dur + settle) / dt), frameEvery = Math.max(1, Math.round(1 / fps / dt));
    const fixedGround = musG >= 2.5;
    const timeLeft = [];
    let stepIdx = 0;
    const onFrame = opts.onFrame;

    function rot() {
      for (let i = 0; i < n; i++) {
        const o = 4 * i, a = q[o], b = q[o + 1], c = q[o + 2], d = q[o + 3], r = 9 * i;
        R[r] = 1 - 2 * (c * c + d * d); R[r + 1] = 2 * (b * c - a * d); R[r + 2] = 2 * (b * d + a * c);
        R[r + 3] = 2 * (b * c + a * d); R[r + 4] = 1 - 2 * (b * b + d * d); R[r + 5] = 2 * (c * d - a * b);
        R[r + 6] = 2 * (b * d - a * c); R[r + 7] = 2 * (c * d + a * b); R[r + 8] = 1 - 2 * (b * b + c * c);
      }
    }
    // residual relative displacement at the joints (relative to the start of the shaking)
    function residual() {
      let res = 0; rot();
      for (let k = 0; k < nc; k++) {
        const a = ca[k], b = cb[k]; if (a < 0) continue;
        const p = (body, r) => { const o = 9 * body, k3 = 3 * k; return [0, 1, 2].map(d => x[3 * body + d] + R[o + 3 * d] * r[k3] + R[o + 3 * d + 1] * r[k3 + 1] + R[o + 3 * d + 2] * r[k3 + 2]); };
        const A = p(a, ra), B = p(b, rb); res = Math.max(res, Math.hypot(B[0] - A[0] - d0[3 * k], B[1] - A[1] - d0[3 * k + 1], B[2] - A[2] - d0[3 * k + 2]));
      }
      return res;
    }
    // ---- collisions between panels that were apart at the start, and with the ground for panels that were not on it
    function applyAt(i, px, py, pz, Fx, Fy, Fz, sign) {
      const i3 = 3 * i, rx = px - x[i3], ry = py - x[i3 + 1], rz = pz - x[i3 + 2];
      F[i3] += sign * Fx; F[i3 + 1] += sign * Fy; F[i3 + 2] += sign * Fz;
      T[i3] += sign * (ry * Fz - rz * Fy); T[i3 + 1] += sign * (rz * Fx - rx * Fz); T[i3 + 2] += sign * (rx * Fy - ry * Fx);
    }
    function velAt(i, px, py, pz, out) {
      const i3 = 3 * i, rx = px - x[i3], ry = py - x[i3 + 1], rz = pz - x[i3 + 2];
      out[0] = v[i3] + w[i3 + 1] * rz - w[i3 + 2] * ry; out[1] = v[i3 + 1] + w[i3 + 2] * rx - w[i3] * rz; out[2] = v[i3 + 2] + w[i3] * ry - w[i3 + 1] * rx;
    }
    const VA = [0, 0, 0], VB = [0, 0, 0], seen = new Set();
    // one active point: normal penalty + damping, tangential spring capped by Coulomb friction
    function pointForce(key, a, b, px, py, pz, nx, ny, nz, pen, muS) {
      velAt(a, px, py, pz, VA); if (b >= 0) velAt(b, px, py, pz, VB); else { VB[0] = VB[1] = VB[2] = 0; }
      const vx = VA[0] - VB[0], vy = VA[1] - VB[1], vz = VA[2] - VB[2], vn = vx * nx + vy * ny + vz * nz;
      let f = CO.k * pen - CO.c * vn; if (f < 0) f = 0;
      let s = cShear.get(key); if (!s) { s = [0, 0, 0]; cShear.set(key, s); }
      seen.add(key);
      const sn = s[0] * nx + s[1] * ny + s[2] * nz; s[0] -= sn * nx; s[1] -= sn * ny; s[2] -= sn * nz;
      const tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz;
      s[0] -= CO.ks * tx * dt; s[1] -= CO.ks * ty * dt; s[2] -= CO.ks * tz * dt;
      const lim = muS * f, sm = Math.hypot(s[0], s[1], s[2]); if (sm > lim) { const c = lim / (sm || 1); s[0] *= c; s[1] *= c; s[2] *= c; }
      const Fx = f * nx + s[0], Fy = f * ny + s[1], Fz = f * nz + s[2];
      applyAt(a, px, py, pz, Fx, Fy, Fz, 1); if (b >= 0) applyAt(b, px, py, pz, Fx, Fy, Fz, -1);
    }
    function collide(time) {
      const { boxC, boxH, spts, excl, skipGroundPt } = CO;
      // broad phase every 50 steps: world boxes of the cores, grown by what can move in that time
      if (stepIdx % 50 === 0) {
        vmax = 0;
        for (let i = 0; i < n; i++) {
          const sp = Math.hypot(v[3 * i], v[3 * i + 1], v[3 * i + 2]) + Math.hypot(w[3 * i], w[3 * i + 1], w[3 * i + 2]) * 1.5;
          if (sp > vmax) vmax = sp;
        }
        const grow = 0.02 + 2 * vmax * 50 * dt, lo = new Float64Array(3 * n), hi = new Float64Array(3 * n);
        for (let i = 0; i < n; i++) {
          const r = 9 * i, cx = boxC[3 * i], cy = boxC[3 * i + 1], cz = boxC[3 * i + 2];
          for (let d = 0; d < 3; d++) {
            const c = x[3 * i + d] + R[r + 3 * d] * cx + R[r + 3 * d + 1] * cy + R[r + 3 * d + 2] * cz;
            const e = Math.abs(R[r + 3 * d]) * boxH[3 * i] + Math.abs(R[r + 3 * d + 1]) * boxH[3 * i + 1] + Math.abs(R[r + 3 * d + 2]) * boxH[3 * i + 2] + grow;
            lo[3 * i + d] = c - e; hi[3 * i + d] = c + e;
          }
        }
        cand.length = 0;
        for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
          if (lo[3 * a] > hi[3 * b] || lo[3 * b] > hi[3 * a] || lo[3 * a + 1] > hi[3 * b + 1] || lo[3 * b + 1] > hi[3 * a + 1] || lo[3 * a + 2] > hi[3 * b + 2] || lo[3 * b + 2] > hi[3 * a + 2]) continue;
          if (!excl.has(a * 65536 + b)) cand.push(a, b);
        }
        CO.groundCand = []; for (let i = 0; i < n; i++) if (lo[3 * i + 2] < zg) CO.groundCand.push(i);
      }
      seen.clear();
      for (let c = 0; c < cand.length; c += 2) {
        for (const [a, b] of [[cand[c], cand[c + 1]], [cand[c + 1], cand[c]]]) {
          const ra9 = 9 * a, rb9 = 9 * b, b3 = 3 * b;
          for (let m = 0; m < 16; m++) {
            const o = 48 * a + 3 * m, sx = spts[o], sy = spts[o + 1], sz = spts[o + 2];
            const px = x[3 * a] + R[ra9] * sx + R[ra9 + 1] * sy + R[ra9 + 2] * sz, py = x[3 * a + 1] + R[ra9 + 3] * sx + R[ra9 + 4] * sy + R[ra9 + 5] * sz, pz = x[3 * a + 2] + R[ra9 + 6] * sx + R[ra9 + 7] * sy + R[ra9 + 8] * sz;
            // into b's body frame, relative to its core centre
            const dx = px - x[b3], dy = py - x[b3 + 1], dz = pz - x[b3 + 2];
            const lx = R[rb9] * dx + R[rb9 + 3] * dy + R[rb9 + 6] * dz - boxC[b3], ly = R[rb9 + 1] * dx + R[rb9 + 4] * dy + R[rb9 + 7] * dz - boxC[b3 + 1], lz = R[rb9 + 2] * dx + R[rb9 + 5] * dy + R[rb9 + 8] * dz - boxC[b3 + 2];
            const ex = boxH[b3] - Math.abs(lx), ey = boxH[b3 + 1] - Math.abs(ly), ez = boxH[b3 + 2] - Math.abs(lz);
            if (ex <= 0 || ey <= 0 || ez <= 0) continue;
            let d = 0, pen = ex; if (ey < pen) { pen = ey; d = 1; } if (ez < pen) { pen = ez; d = 2; }
            const sg = (d === 0 ? lx : d === 1 ? ly : lz) >= 0 ? 1 : -1;
            const nx = sg * R[rb9 + d], ny = sg * R[rb9 + 3 + d], nz = sg * R[rb9 + 6 + d];
            pointForce(((a * 65536 + b) * 16 + m), a, b, px, py, pz, nx, ny, nz, pen, mus);
          }
        }
      }
      for (const i of CO.groundCand || []) {
        const r9 = 9 * i;
        for (let m = 0; m < 16; m++) {
          if (skipGroundPt && skipGroundPt[16 * i + m]) continue;
          const o = 48 * i + 3 * m, sx = spts[o], sy = spts[o + 1], sz = spts[o + 2];
          const pz = x[3 * i + 2] + R[r9 + 6] * sx + R[r9 + 7] * sy + R[r9 + 8] * sz;
          if (pz >= zg) continue;
          const px = x[3 * i] + R[r9] * sx + R[r9 + 1] * sy + R[r9 + 2] * sz, py = x[3 * i + 1] + R[r9 + 3] * sx + R[r9 + 4] * sy + R[r9 + 5] * sz;
          pointForce(-((i + 1) * 16 + m), i, -1, px, py, pz, 0, 0, 1, zg - pz, musG);
        }
      }
      if (cShear.size > seen.size) for (const k of cShear.keys()) if (!seen.has(k)) cShear.delete(k);
    }
    function record(t) {
      const f = new Float32Array(7 * n);
      for (let i = 0; i < n; i++) {
        f[7 * i] = x[3 * i] - com[3 * i]; f[7 * i + 1] = x[3 * i + 1] - com[3 * i + 1]; f[7 * i + 2] = x[3 * i + 2] - com[3 * i + 2];
        f[7 * i + 3] = q[4 * i]; f[7 * i + 4] = q[4 * i + 1]; f[7 * i + 5] = q[4 * i + 2]; f[7 * i + 6] = q[4 * i + 3];
      }
      frames.push({ t, f });
      if (onFrame) onFrame(t, f, maxRel);
    }

    for (stepIdx = 0; stepIdx < nSteps; stepIdx++) {
      const time = stepIdx * dt - settle;        // earthquake starts at time 0, gravity settles before
      const gScale = time < -settle / 2 ? (time + settle) / (settle / 2) : 1;
      const ag = time >= 0 ? ground(time) : [0, 0, 0];
      rot();
      for (let i = 0; i < n; i++) {
        const m = mass[i];
        F[3 * i] = -m * ag[0]; F[3 * i + 1] = -m * ag[1]; F[3 * i + 2] = -m * (g * gScale + ag[2]);
        T[3 * i] = 0; T[3 * i + 1] = 0; T[3 * i + 2] = 0;
      }
      for (let k = 0; k < nc; k++) {
        const a = ca[k], b = cb[k], k3 = 3 * k, ax = cax[k];
        const rbx0 = rb[k3], rby0 = rb[k3 + 1], rbz0 = rb[k3 + 2], Rb = 9 * b, b3 = 3 * b;
        const rBx = R[Rb] * rbx0 + R[Rb + 1] * rby0 + R[Rb + 2] * rbz0, rBy = R[Rb + 3] * rbx0 + R[Rb + 4] * rby0 + R[Rb + 5] * rbz0, rBz = R[Rb + 6] * rbx0 + R[Rb + 7] * rby0 + R[Rb + 8] * rbz0;
        const pbx = x[b3] + rBx, pby = x[b3 + 1] + rBy, pbz = x[b3 + 2] + rBz;
        let pax, pay, paz, nx, ny, nz, vax = 0, vay = 0, vaz = 0, rAx = 0, rAy = 0, rAz = 0, a3 = 0;
        if (a < 0) { pax = pbx; pay = pby; paz = zg; nx = 0; ny = 0; nz = 1; }
        else {
          const Ra = 9 * a; a3 = 3 * a;
          const rax0 = ra[k3], ray0 = ra[k3 + 1], raz0 = ra[k3 + 2];
          rAx = R[Ra] * rax0 + R[Ra + 1] * ray0 + R[Ra + 2] * raz0; rAy = R[Ra + 3] * rax0 + R[Ra + 4] * ray0 + R[Ra + 5] * raz0; rAz = R[Ra + 6] * rax0 + R[Ra + 7] * ray0 + R[Ra + 8] * raz0;
          pax = x[a3] + rAx; pay = x[a3 + 1] + rAy; paz = x[a3 + 2] + rAz;
          nx = R[Ra + ax]; ny = R[Ra + 3 + ax]; nz = R[Ra + 6 + ax];
          vax = v[a3] + w[a3 + 1] * rAz - w[a3 + 2] * rAy; vay = v[a3 + 1] + w[a3 + 2] * rAx - w[a3] * rAz; vaz = v[a3 + 2] + w[a3] * rAy - w[a3 + 1] * rAx;
        }
        const dx = pbx - pax, dy = pby - pay, dz = pbz - paz;
        const gap = dx * nx + dy * ny + dz * nz;
        // relative displacement bookkeeping (shaking-induced = change since the shaking started; collapse uses the total)
        if (time >= 0 && !frozen) {
          if (!based) { if (a < 0) { d0[k3] = pbx; d0[k3 + 1] = pby; d0[k3 + 2] = gap > 0 ? gap : 0; } else { d0[k3] = dx; d0[k3 + 1] = dy; d0[k3 + 2] = dz; const r0 = Math.sqrt(dx * dx + dy * dy + dz * dz); if (r0 > maxSettle) maxSettle = r0; } }
          if (a < 0) {
            const sx = pbx - d0[k3], sy = pby - d0[k3 + 1], s = Math.sqrt(sx * sx + sy * sy);
            if (s > maxSlide) maxSlide = s;
            if (gap - d0[k3 + 2] > maxUplift) maxUplift = gap - d0[k3 + 2];
          } else {
            const ex = dx - d0[k3], ey = dy - d0[k3 + 1], ez = dz - d0[k3 + 2], rel = Math.sqrt(ex * ex + ey * ey + ez * ez);
            // per-panel slip (the weak-point colour): a floor lying on the ground does not take the slip of the panel
            // standing on it; between two floors (tiles sliding on the ground) it counts for neither
            const fa = floorP && floorP[a], fb = floorP && floorP[b];
            if (!fa && rel > maxRel[a]) maxRel[a] = rel;
            if (!fb && rel > maxRel[b]) maxRel[b] = rel;
            if (relK && rel > relK[k]) relK[k] = rel;
            if (rel > maxJoint) maxJoint = rel;
            const tot = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (tot > jointLim && tCollapse < 0) tCollapse = time;
          }
        }
        // play: faces made by hand do not fit tight; force only once the play (and any earlier crushing) is taken up
        const pen = -(gap + (clr ? clr[k] : 0)) - dp[k];
        if (pen <= 0) { fs[k3] = fs[k3 + 1] = fs[k3 + 2] = 0; fn[k] = 0; slide[k] = 0; continue; }
        const vbx = v[b3] + w[b3 + 1] * rBz - w[b3 + 2] * rBy, vby = v[b3 + 1] + w[b3 + 2] * rBx - w[b3] * rBz, vbz = v[b3 + 2] + w[b3] * rBy - w[b3 + 1] * rBx;
        const vx = vbx - vax, vy = vby - vay, vz = vbz - vaz, vn = vx * nx + vy * ny + vz * nz;
        let fe = kN[k] * pen;
        if (fyA) {
          // EPS (face contacts): yield then slow hardening up to densification limit; OSB edges: plateau capped at t/4
          const hard = face && face[k] ? model.mat.epsYield + model.mat.epsHard * dp[k] / model.tE : 1;
          const Fy = fyA[k] * model.area[k] * hard;
          const dpMax = face && face[k] ? 0.75 * model.tE : 0.25 * model.t;
          if (fe > Fy && dp[k] < dpMax) {
            const add = Math.min(dpMax - dp[k], (fe - Fy) / kN[k]);
            dp[k] += add;
            fe -= add * kN[k];
            if (dp[k] > maxCrush && !frozen) maxCrush = dp[k];
          }
        }
        let f = fe - cN[k] * vn; if (f < 0) f = 0;
        fn[k] = f;
        if (time >= 0 && !frozen && f > 0 && (!face || face[k])) { const p = f / model.area[k]; if (p > maxPress) maxPress = p; }
        // shear spring: keep in the current tangent plane, add increment, Coulomb cap
        let sx = fs[k3], sy = fs[k3 + 1], sz = fs[k3 + 2];
        const sn = sx * nx + sy * ny + sz * nz; sx -= sn * nx; sy -= sn * ny; sz -= sn * nz;
        const tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz;
        sx -= kS[k] * tx * dt; sy -= kS[k] * ty * dt; sz -= kS[k] * tz * dt;
        const mu = a < 0 ? (slide[k] ? mukG : musG) : (slide[k] ? muk : mus);
        const lim = mu * f, sm = Math.sqrt(sx * sx + sy * sy + sz * sz);
        let Fx, Fy, Fz;
        if (sm > lim) {
          const s = lim / (sm || 1); sx *= s; sy *= s; sz *= s; slide[k] = 1;
          Fx = f * nx + sx; Fy = f * ny + sy; Fz = f * nz + sz;
        } else {
          slide[k] = 0;
          let dxs = -cS[k] * tx, dys = -cS[k] * ty, dzs = -cS[k] * tz;
          const tot = Math.sqrt((sx + dxs) ** 2 + (sy + dys) ** 2 + (sz + dzs) ** 2);
          if (tot > lim) { const s = lim / tot; dxs = (sx + dxs) * s - sx; dys = (sy + dys) * s - sy; dzs = (sz + dzs) * s - sz; }
          Fx = f * nx + sx + dxs; Fy = f * ny + sy + dys; Fz = f * nz + sz + dzs;
        }
        fs[k3] = sx; fs[k3 + 1] = sy; fs[k3 + 2] = sz;
        // force on b at its contact point, reaction on a
        F[b3] += Fx; F[b3 + 1] += Fy; F[b3 + 2] += Fz;
        T[b3] += rBy * Fz - rBz * Fy; T[b3 + 1] += rBz * Fx - rBx * Fz; T[b3 + 2] += rBx * Fy - rBy * Fx;
        if (a >= 0) {
          F[a3] -= Fx; F[a3 + 1] -= Fy; F[a3 + 2] -= Fz;
          T[a3] -= rAy * Fz - rAz * Fy; T[a3 + 1] -= rAz * Fx - rAx * Fz; T[a3 + 2] -= rAx * Fy - rAy * Fx;
        }
      }
      // screws: elastic link until the withdrawal / shear interaction reaches 1, then it is gone for good
      for (let s = 0; s < SC.n; s++) {
        if (scDead[s]) continue;
        const a = SC.a[s], b = SC.b[s], s3 = 3 * s, Ra = 9 * a, Rb = 9 * b, a3 = 3 * a, b3 = 3 * b;
        const ax0 = SC.ra[s3], ay0 = SC.ra[s3 + 1], az0 = SC.ra[s3 + 2], bx0 = SC.rb[s3], by0 = SC.rb[s3 + 1], bz0 = SC.rb[s3 + 2];
        const rAx = R[Ra] * ax0 + R[Ra + 1] * ay0 + R[Ra + 2] * az0, rAy = R[Ra + 3] * ax0 + R[Ra + 4] * ay0 + R[Ra + 5] * az0, rAz = R[Ra + 6] * ax0 + R[Ra + 7] * ay0 + R[Ra + 8] * az0;
        const rBx = R[Rb] * bx0 + R[Rb + 1] * by0 + R[Rb + 2] * bz0, rBy = R[Rb + 3] * bx0 + R[Rb + 4] * by0 + R[Rb + 5] * bz0, rBz = R[Rb + 6] * bx0 + R[Rb + 7] * by0 + R[Rb + 8] * bz0;
        const dx = x[b3] + rBx - x[a3] - rAx, dy = x[b3 + 1] + rBy - x[a3 + 1] - rAy, dz = x[b3 + 2] + rBz - x[a3 + 2] - rAz;
        const ex = R[Ra + SC.ax[s]], ey = R[Ra + 3 + SC.ax[s]], ez = R[Ra + 6 + SC.ax[s]];
        const dax = dx * ex + dy * ey + dz * ez, dvx = dx - dax * ex, dvy = dy - dax * ey, dvz = dz - dax * ez;
        if (Math.abs(dax) > SC.duAx || Math.sqrt(dvx * dvx + dvy * dvy + dvz * dvz) > SC.duV) { scDead[s] = 1; screwsBroken++; continue; }
        const p4 = 4 * s;
        // shear: elastic-perfectly-plastic (return mapping on the slip vector)
        let evx = dvx - scP[p4], evy = dvy - scP[p4 + 1], evz = dvz - scP[p4 + 2];
        const ev = Math.sqrt(evx * evx + evy * evy + evz * evz), evMax = SC.Rv / SC.k;
        if (ev > evMax) { const c = (ev - evMax) / ev; scP[p4] += evx * c; scP[p4 + 1] += evy * c; scP[p4 + 2] += evz * c; evx -= evx * c; evy -= evy * c; evz -= evz * c; }
        // axial: elastic-perfectly-plastic up to the withdrawal capacity
        let ea = dax - scP[p4 + 3]; const eaMax = SC.Rax / SC.k;
        if (Math.abs(ea) > eaMax) { const ea2 = Math.sign(ea) * eaMax; scP[p4 + 3] += ea - ea2; ea = ea2; }
        const Fx = -SC.k * (evx + ea * ex), Fy = -SC.k * (evy + ea * ey), Fz = -SC.k * (evz + ea * ez);
        F[b3] += Fx; F[b3 + 1] += Fy; F[b3 + 2] += Fz;
        T[b3] += rBy * Fz - rBz * Fy; T[b3 + 1] += rBz * Fx - rBx * Fz; T[b3 + 2] += rBx * Fy - rBy * Fx;
        F[a3] -= Fx; F[a3 + 1] -= Fy; F[a3 + 2] -= Fz;
        T[a3] -= rAy * Fz - rAz * Fy; T[a3 + 1] -= rAz * Fx - rAx * Fz; T[a3 + 2] -= rAx * Fy - rAy * Fx;
      }
      if (CO) collide(time);
      if (time >= 0) based = true;
      // integrate
      for (let i = 0; i < n; i++) {
        const i3 = 3 * i, m = mass[i], r = 9 * i;
        v[i3] += F[i3] / m * dt; v[i3 + 1] += F[i3 + 1] / m * dt; v[i3 + 2] += F[i3 + 2] / m * dt;
        x[i3] += v[i3] * dt; x[i3 + 1] += v[i3 + 1] * dt; x[i3 + 2] += v[i3 + 2] * dt;
        // world inertia Iw = R I0 R^T ; angular momentum form: dω = Iw^-1 (T - ω × Iw ω) dt
        const wx = w[i3], wy = w[i3 + 1], wz = w[i3 + 2];
        // body-frame ω_b = R^T ω
        const bx = R[r] * wx + R[r + 3] * wy + R[r + 6] * wz, by = R[r + 1] * wx + R[r + 4] * wy + R[r + 7] * wz, bz = R[r + 2] * wx + R[r + 5] * wy + R[r + 8] * wz;
        const Tbx = R[r] * T[i3] + R[r + 3] * T[i3 + 1] + R[r + 6] * T[i3 + 2], Tby = R[r + 1] * T[i3] + R[r + 4] * T[i3 + 1] + R[r + 7] * T[i3 + 2], Tbz = R[r + 2] * T[i3] + R[r + 5] * T[i3 + 1] + R[r + 8] * T[i3 + 2];
        const I = I0, J = I0inv, o9 = 9 * i;
        const Lx = I[o9] * bx + I[o9 + 1] * by + I[o9 + 2] * bz, Ly = I[o9 + 3] * bx + I[o9 + 4] * by + I[o9 + 5] * bz, Lz = I[o9 + 6] * bx + I[o9 + 7] * by + I[o9 + 8] * bz;
        const ex = Tbx - (by * Lz - bz * Ly), ey = Tby - (bz * Lx - bx * Lz), ez = Tbz - (bx * Ly - by * Lx);
        const ax_ = J[o9] * ex + J[o9 + 1] * ey + J[o9 + 2] * ez, ay_ = J[o9 + 3] * ex + J[o9 + 4] * ey + J[o9 + 5] * ez, az_ = J[o9 + 6] * ex + J[o9 + 7] * ey + J[o9 + 8] * ez;
        const nbx = bx + ax_ * dt, nby = by + ay_ * dt, nbz = bz + az_ * dt;
        const nwx = R[r] * nbx + R[r + 1] * nby + R[r + 2] * nbz, nwy = R[r + 3] * nbx + R[r + 4] * nby + R[r + 5] * nbz, nwz = R[r + 6] * nbx + R[r + 7] * nby + R[r + 8] * nbz;
        w[i3] = nwx; w[i3 + 1] = nwy; w[i3 + 2] = nwz;
        const o = 4 * i, qa = q[o], qb = q[o + 1], qc = q[o + 2], qd = q[o + 3], h = 0.5 * dt;
        let na = qa + h * (-nwx * qb - nwy * qc - nwz * qd), nb = qb + h * (nwx * qa + nwy * qd - nwz * qc),
            ncq = qc + h * (-nwx * qd + nwy * qa + nwz * qb), nd = qd + h * (nwx * qc - nwy * qb + nwz * qa);
        const L = Math.sqrt(na * na + nb * nb + ncq * ncq + nd * nd);
        q[o] = na / L; q[o + 1] = nb / L; q[o + 2] = ncq / L; q[o + 3] = nd / L;
      }
      if (stepIdx % frameEvery === 0 && (time >= -1e-9 || opts.recordAll)) {
        record(time);
      }
      if (opts.onProgress && stepIdx % 2000 === 0) opts.onProgress((stepIdx * dt - settle) / dur);
      if (!frozen && tCollapse >= 0 && time > tCollapse + afterCollapse) {
        frozen = true; resFrozen = residual();
        if (!opts.runToEnd) break;
      }
    }
    const resJoint = frozen ? resFrozen : residual();
    return { frames, fps, dt, maxRel, relK, maxJoint, resJoint, maxSlide, maxUplift, maxPress, maxCrush, crushArr: dp, screwsBroken, screwsTotal: SC.n || 0, tCollapse, collapsed: tCollapse >= 0, fixedGround, settleJoint: maxSettle };
  }

  // damage grade from the response (joint = relative displacement between touching panels, metres)
  function settleGrade(r) { return r.collapsed ? 3 : r.settleJoint > 0.010 ? 2 : r.settleJoint > 0.002 ? 1 : 0; }
  function grade(r, t) {
    if (r.collapsed) return 3;                    // a finger joint disengaged by > t/2: pieces come apart
    if (r.maxJoint > 0.010 || r.resJoint > 0.005 || r.maxCrush > 0.005) return 2;  // visible slip / opening of joints, or EPS crushed by more than 5 mm
    if (r.maxJoint > 0.002 || r.maxUplift > 0.005) return 1;  // small slip or rocking of panels, returns (sliding of the whole form is reported separately)
    return 0;
  }

  // ------------------------------------------------------------------ ground motion
  // rec = {fs, I, ns:Int16Array, ew, ud, scale(gal per unit)} ; returns a(t) in m/s2 rotated by angle (deg) about z
  function groundFn(rec, intensity, angleDeg, useVertical) {
    const s = Math.pow(10, (intensity - rec.I) / 2) * rec.unit / 100;   // gal -> m/s2 and intensity scaling
    const c = Math.cos(angleDeg * Math.PI / 180), sn = Math.sin(angleDeg * Math.PI / 180), N = rec.ns.length, fs = rec.fs;
    return t => {
      const u = t * fs, i = Math.floor(u), f = u - i;
      if (i < 0 || i + 1 >= N) return [0, 0, 0];
      const lerp = arr => (arr[i] * (1 - f) + arr[i + 1] * f) * s;
      const e = lerp(rec.ew), nn = lerp(rec.ns);   // x = east, y = north
      return [c * e - sn * nn, sn * e + c * nn, useVertical === false ? 0 : lerp(rec.ud)];
    };
  }

  const API = { MODEL_VER, DEF, MAT, buildModel, simulate, grade, settleGrade, groundFn };
  root.FHD = API;
  if (typeof module === 'object' && module.exports) module.exports = API;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this);
