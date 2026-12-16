// Invisible positioning guides for the peony-rose. Nothing here is ever rendered:
// every surface below only tells sentences where to stand.
import * as THREE from 'three'
import { v3, COMP, rng32, Picker, lerpColor, layLine, pushWord, pack } from './typographyPlacement'

const DEG = Math.PI / 180
const GOLDEN = 137.50776 * DEG
const clamp = THREE.MathUtils.clamp
const smooth = THREE.MathUtils.smoothstep

const PAL = {
  petal: [[0, '#3f0619'], [0.2, '#7c0f38'], [0.42, '#bf1f5c'], [0.64, '#e4517f'], [0.84, '#f594b1'], [1, '#fcd6df']],
  innerPetal: [[0, '#4a0626'], [0.4, '#9a1050'], [0.75, '#d43c78'], [1, '#f287ac']],
  edge: [[0, '#f6a9bf'], [0.55, '#fbc9d3'], [1, '#f1cf9f']],
  centre: [[0, '#fbedc8'], [0.5, '#ecc58a'], [1, '#c9607f']],
  stem: [[0, '#0d3524'], [0.5, '#1d6a45'], [1, '#4f9d6e']],
  leaf: [[0, '#13492f'], [0.45, '#2f8f5c'], [1, '#a8d8b0']],
  sepal: [[0, '#164a31'], [1, '#86c196']],
}

/** Stem guide: a gently S-curved cubic from the mirror floor up to the receptacle. */
export const STEM = {
  P0: v3(0, 0, 0),
  P1: v3(0.75, 2.2, -0.4),
  P2: v3(-0.6, 4.25, 0.4),
  P3: v3(0.05, 6.0, 0.12),
}

export function buildFlower(entries, { seed = 11, density = 1 } = {}) {
  const rnd = rng32(seed)
  const ctx = { rnd, picker: new Picker(entries, rnd), out: [] }
  const sp = (x) => x / Math.sqrt(density) // line spacing scales with density

  const stemCurve = new THREE.CubicBezierCurve3(STEM.P0, STEM.P1, STEM.P2, STEM.P3)
  const headBase = STEM.P3.clone()
  const axis = STEM.P3.clone().sub(STEM.P2).normalize().lerp(v3(0, 1, 0), 0.55).normalize()
  const headQ = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), axis)
  const headM = new THREE.Matrix4().compose(headBase, headQ, v3(1, 1, 1))
  const toWorld = (p) => p.applyMatrix4(headM)
  const sway = (P) => clamp(P.y / headBase.y, 0, 1.3)

  /* ------------------------------------------------ stem ---- */
  // parallel-transported frames along the *parametric* t, matching bez(t) in the shader
  const SEG = 300
  const frames = { normals: [], binormals: [] }
  {
    let Nn = v3(1, 0, 0)
    for (let i = 0; i <= SEG; i++) {
      const T = stemCurve.getTangent(i / SEG).normalize()
      Nn = Nn.clone().addScaledVector(T, -Nn.dot(T)).normalize()
      frames.normals.push(Nn)
      frames.binormals.push(T.clone().cross(Nn).normalize())
    }
  }
  const stemR = (t) => 0.075 + 0.045 * Math.pow(1 - t, 1.4) + 0.06 * Math.pow(1 - smooth(t, 0, 0.05), 2)
  const stemS = (rScale) => (t, ang) => {
    const tt = clamp(t, 0, 1)
    const C = stemCurve.getPoint(tt)
    const i = Math.round(tt * SEG)
    const r = stemR(tt) * rScale
    return C.addScaledVector(frames.normals[i], Math.cos(ang) * r).addScaledVector(frames.binormals[i], Math.sin(ang) * r)
  }
  for (const L of [{ n: 9, r: 1, tw: 1.7, c: 1 }, { n: 7, r: 0.7, tw: -1.25, c: 0.6 }]) {
    const S = stemS(L.r)
    for (let s = 0; s < L.n; s++) {
      const a0 = (s / L.n) * Math.PI * 2 + rnd() * 0.25
      layLine(ctx, {
        S, line: (t) => [t, a0 + L.tw * Math.PI * 2 * t],
        next: (t) => [t, a0 + (Math.PI * 2) / L.n + L.tw * Math.PI * 2 * t],
        t0: 0.004, t1: 0.995, fill: 1.25, maxH: 0.14,
        decorate: (w) => {
          const c = lerpColor(PAL.stem, w.tc + (rnd() - 0.5) * 0.18).multiplyScalar(L.c * (1 - 0.45 * smooth(w.tc, 0.85, 1)))
          Object.assign(w, { comp: COMP.STEM, color: c, delay: w.tc, hinge: w.pose[1].P.clone(), sway: sway(w.pose[1].P) })
        },
      })
    }
  }

  /* ------------------------------------------------ leaves ---- */
  const leaves = [
    { t: 0.24, az: 205, L: 2.3, W: 0.66, elev: [80, 26], droop: [4, 46], fold: [1.2, 0.34], twist: 0.35 },
    { t: 0.43, az: 28, L: 2.0, W: 0.58, elev: [82, 30], droop: [4, 42], fold: [1.2, 0.3], twist: -0.4 },
    { t: 0.62, az: 118, L: 1.45, W: 0.44, elev: [84, 36], droop: [4, 36], fold: [1.2, 0.34], twist: 0.3 },
  ]
  leaves.forEach((lf, li) => {
    const base = stemCurve.getPoint(lf.t)
    const D = v3(Math.cos(lf.az * DEG), 0, Math.sin(lf.az * DEG))
    base.addScaledVector(D, stemR(lf.t) * 0.8)
    const up = v3(0, 1, 0), Lt = D.clone().cross(up).normalize()
    const N = 72
    const mid = [0, 1].map((pose) => {
      const arr = []
      let x = 0, y = 0
      for (let i = 0; i <= N; i++) {
        const e = (lf.elev[pose] - lf.droop[pose] * Math.pow(i / N, 1.4)) * DEG
        arr.push([x, y, e])
        x += (Math.cos(e) * lf.L) / N
        y += (Math.sin(e) * lf.L) / N
      }
      return arr
    })
    const shape = (u) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.62))), 0.85)
    const S = (u, v, pose) => {
      const f = clamp(u, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)), k = f - i
      const A = mid[pose][i], B = mid[pose][i + 1]
      const x = A[0] + (B[0] - A[0]) * k, y = A[1] + (B[1] - A[1]) * k, e = A[2] + (B[2] - A[2]) * k
      const nUp = D.clone().multiplyScalar(-Math.sin(e)).addScaledVector(up, Math.cos(e))
      const tw = lf.twist * u
      const lat = Lt.clone().multiplyScalar(Math.cos(tw)).addScaledVector(nUp, Math.sin(tw))
      const nn = Lt.clone().multiplyScalar(-Math.sin(tw)).addScaledVector(nUp, Math.cos(tw))
      const w = lf.W * shape(u) * (pose === 0 ? 0.4 : 1)
      return base.clone().addScaledVector(D, x).addScaledVector(up, y).addScaledVector(lat, v * w)
        .addScaledVector(nn, lf.fold[pose] * Math.abs(v) * w * 0.8 + 0.04 * lf.W * Math.sin(u * 11 + v * 3) * v * v)
    }
    const hinge = S(0, 0, 1)
    const deco = (kind) => (w) => {
      const [u, v] = w.ab
      const tone = kind === 'rib' ? 0.92 : kind === 'edge' ? 0.85 : 0.38 + 0.5 * Math.abs(v)
      const c = lerpColor(PAL.leaf, tone + (rnd() - 0.5) * 0.1)
      if (kind === 'rib') c.multiplyScalar(1.1)
      Object.assign(w, {
        comp: COMP.LEAF, color: c, hinge, sway: sway(hinge),
        delay: clamp(li * 0.14 + u * 0.5 + Math.abs(v) * 0.16 + rnd() * 0.08, 0, 1), open: li * 0.2,
      })
    }
    layLine(ctx, { S, line: (t) => [t, 0], t0: 0.02, t1: 0.97, hScale: (t) => 0.035 + 0.045 * Math.sin(Math.PI * Math.min(1, t * 1.2)), decorate: deco('rib') })
    const veins = Math.round(30 * Math.sqrt(density)), kk = 0.38, du = 0.98 / veins
    for (const side of [-1, 1]) {
      for (let j = 0; j < veins; j++) {
        const u0 = j * du + 0.02
        layLine(ctx, {
          S, line: (t) => [u0 + kk * t, side * t], next: (t) => [u0 + du + kk * t, side * t],
          t0: 0.07, t1: Math.min(0.93, (0.995 - u0) / kk), fill: 1.6, minH: 0.014, maxH: 0.12, decorate: deco('vein'),
        })
      }
      // the leaf's contour, drawn by one continuous chain of sentences
      layLine(ctx, { S, line: (t) => [t, side * 0.985], t0: 0.03, t1: 0.985, hScale: () => 0.045, gap: 0.12, decorate: deco('edge') })
    }
  })

  /* ------------------------------------------------ head: shared petal guide ---- */
  // Rose petal outline: narrow claw at the base, broad rounded top.
  const petalShape = (u) => {
    const x = 2 * Math.pow(clamp(u, 0, 1), 1.3) - 1
    return Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(x), 2.4)))
  }
  const sepalShape = (u) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.55))), 1.1)

  function petalGuide(P) {
    const N = 64
    const er = v3(Math.cos(P.theta), 0, Math.sin(P.theta))
    const cl = [0, 1].map((pose) => {
      const phi = P.phi[pose] * DEG, bend = P.bend[pose] * DEG
      const arr = []
      let rho = 0, y = 0
      for (let k = 0; k <= N; k++) {
        const a = phi + bend * Math.pow(k / N, 1.5)
        arr.push([rho, y, a])
        rho += (Math.sin(a) * P.L) / N
        y += (Math.cos(a) * P.L) / N
      }
      return arr
    })
    const up = v3(0, 1, 0)
    return (u, v, pose) => {
      const f = clamp(u, 0, 1) * N, k = Math.min(N - 1, Math.floor(f)), q = f - k
      const A = cl[pose][k], B = cl[pose][k + 1]
      const rho = P.r0 + A[0] + (B[0] - A[0]) * q, y = A[1] + (B[1] - A[1]) * q, a = A[2] + (B[2] - A[2]) * q
      const w = P.W * P.shape(u)
      const s = v * w
      // wrap the petal around the flower's axis (tight for inner petals = the rose spiral)
      const Rw = Math.max(rho, 0.1) / Math.max(P.wrap[pose], 0.05)
      const al = clamp(s / Rw, -2.6, 2.6)
      const c = er.clone().multiplyScalar(rho - Rw)
      const ea = v3(Math.cos(P.theta + al), 0, Math.sin(P.theta + al))
      const nin = ea.clone().multiplyScalar(-Math.cos(a)).addScaledVector(up, Math.sin(a))
      const cup = P.cup[pose] * w * v * v * (0.4 + 0.6 * u)
      const roll = P.roll[pose] * w * (smooth(u, 0.45, 1) * Math.pow(Math.abs(v), 2.5) + 0.45 * smooth(u, 0.8, 1))
      const ruffle = 0.05 * P.W * Math.sin(u * 11 + v * 4 + P.seed) * v * v * u
      return toWorld(c.addScaledVector(ea, Rw).addScaledVector(up, y + P.lift).addScaledVector(nin, cup - roll + ruffle))
    }
  }

  const TINTS = [new THREE.Color('#9e0f3e'), new THREE.Color('#c2187a'), new THREE.Color('#f7c8d2'), new THREE.Color('#f2d9bf')]
  function drawPetal(P, comp, palette, k, dBase, openDelay) {
    const S = petalGuide(P)
    // each petal gets its own nuance: raspberry, magenta, blush or ivory-champagne
    const tint = TINTS[Math.floor(rnd() * TINTS.length)], tintAmt = comp === COMP.PETAL ? 0.12 + rnd() * 0.22 : 0
    const hinge = S(0, 0, 1)
    const K = Math.round(clamp((2 * P.W) / sp(0.078), 5, 34))
    const sheets = k > 0.35 || comp === COMP.SEPAL ? [0, 1] : [0]
    for (const sheet of sheets) {
      const off = -0.024 * P.W
      const Ss = sheet
        ? (u, v, pose) => {
            const p = S(u, v, pose)
            const n = S(u + 1e-3, v, pose).sub(S(u - 1e-3, v, pose)).cross(S(u, v + 1e-3, pose).sub(S(u, v - 1e-3, pose))).normalize()
            return p.addScaledVector(n, off)
          }
        : S
      for (let j = 0; j < K; j++) {
        const v0 = -1 + ((j + 0.5 + sheet * 0.5) * 2) / K
        if (v0 >= 0.999) continue
        layLine(ctx, {
          S: Ss, line: (t) => [t, v0], next: (t) => [t, v0 + 2 / K], t0: 0.03, t1: 0.985,
          fill: 1.42, minH: 0.012, maxH: 0.13,
          decorate: (w) => {
            const u = w.tc
            const tone = 0.06 + u * 0.78 + Math.abs(v0) * 0.08 + (rnd() - 0.5) * 0.12
            const c = lerpColor(palette, tone)
            c.lerp(tint, tintAmt).multiplyScalar((0.55 + 0.45 * smooth(u, 0, 0.55)) * (sheet ? 0.55 : 1))
            Object.assign(w, { comp, color: c, hinge, delay: clamp(dBase + u * 0.06 + rnd() * 0.04, 0, 1), open: openDelay, sway: 1, aux: k })
          },
        })
      }
    }
    // the petal's silhouette, traced by a chain of sentences
    for (const side of [-1, 1]) {
      layLine(ctx, {
        S, line: (t) => [t, side * 0.975], t0: 0.04, t1: 0.995, hScale: () => (comp === COMP.SEPAL ? 0.04 : 0.032 + 0.03 * k), gap: 0.1,
        decorate: (w) => {
          const c = comp === COMP.SEPAL ? lerpColor(PAL.sepal, 0.9) : lerpColor(PAL.edge, rnd() * 0.7 + 0.3 * w.tc).lerp(tint, tintAmt).multiplyScalar(0.62 + 0.18 * k)
          Object.assign(w, { comp, color: c, hinge, delay: clamp(dBase + 0.03 + w.tc * 0.05, 0, 1), open: openDelay, sway: 1, aux: k })
        },
      })
    }
  }

  /* ------------------------------------------------ sepals ---- */
  for (let i = 0; i < 5; i++) {
    drawPetal({
      theta: (i / 5) * Math.PI * 2 + 0.3, r0: 0.34, L: 1.05 + rnd() * 0.2, W: 0.3, lift: -0.12, seed: rnd() * 6, shape: sepalShape,
      phi: [12, 118 + rnd() * 10], bend: [-14, 26], wrap: [0.9, 0.2], cup: [0.6, 0.3], roll: [0, 0],
    }, COMP.SEPAL, PAL.sepal, 0.5, 0.16 + rnd() * 0.06, rnd() * 0.04)
  }

  /* ------------------------------------------------ petals: phyllotaxis, inner -> outer ---- */
  const NP = 72
  for (let i = 0; i < NP; i++) {
    const k = i / (NP - 1)
    const j = () => (rnd() - 0.5)
    drawPetal({
      theta: i * GOLDEN + j() * 0.15,
      r0: 0.26 + 0.34 * k,
      L: (0.5 + 1.9 * Math.pow(k, 0.75)) * (0.92 + rnd() * 0.16),
      W: (0.34 + 0.98 * Math.pow(k, 0.62)) * (0.9 + rnd() * 0.2),
      lift: 0.16 * (1 - k) - 0.04,
      seed: rnd() * 6,
      shape: petalShape,
      phi: [3 + 16 * k, 5 + 100 * Math.pow(k, 1.3) + j() * 10],
      bend: [-(8 + 58 * Math.pow(k, 1.2)), -14 + 52 * k + j() * 8],
      wrap: [1.0, Math.max(0.12, 0.95 - 0.8 * k)],
      cup: [1.0, 0.95 - 0.5 * k],
      roll: [0, 0.4 * k],
    }, COMP.PETAL, k < 0.3 ? PAL.innerPetal : PAL.petal, k,
    (1 - k) * 0.66, clamp((1 - k) * 0.72 + rnd() * 0.05, 0, 1))
  }

  /* ------------------------------------------------ spiral centre ---- */
  const domes = [
    { R: 0.27, hgt: 0.16, lift: 0.08, arms: 5, turns: 3.6, dir: 1 },
    { R: 0.17, hgt: 0.12, lift: 0.17, arms: 4, turns: 2.6, dir: -1 },
  ]
  domes.forEach((d, di) => {
    const dome = (r) => d.hgt * Math.pow(Math.max(0, 1 - (r / d.R) ** 2), 0.7)
    const S = (r, ang) => toWorld(v3(r * Math.cos(ang), d.lift + dome(r), r * Math.sin(ang)))
    for (let a = 0; a < d.arms; a++) {
      const a0 = (a / d.arms) * Math.PI * 2 + di
      layLine(ctx, {
        S,
        line: (t) => [d.R * t, a0 + d.dir * d.turns * Math.PI * 2 * t],
        next: (t) => [d.R * t, a0 + (d.dir * Math.PI * 2) / d.arms + d.dir * d.turns * Math.PI * 2 * t],
        t0: 0.06, t1: 0.99, fill: 1.4, minH: 0.006, maxH: 0.05,
        hScale: (t) => 0.55 + 0.45 * t, // sentences shrink toward the heart of the spiral
        decorate: (w) => {
          const t = w.ab[0] / d.R
          const c = lerpColor(PAL.centre, t * 0.9 + (rnd() - 0.5) * 0.12).multiplyScalar(0.8 + 0.2 * t)
          Object.assign(w, { comp: COMP.CENTRE, color: c, hinge: w.pose[1].P.clone(), delay: clamp(0.92 - t * 0.14 - di * 0.02 + rnd() * 0.02, 0, 1), sway: 1 })
        },
      })
    }
  })

  const attributes = pack(ctx.out, rnd)
  const langs = new Set(ctx.out.map((w) => w.ph.lang))
  return { attributes, count: ctx.out.length, languages: langs.size, headBase }
}
