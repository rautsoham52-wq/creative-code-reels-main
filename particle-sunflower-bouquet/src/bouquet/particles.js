// Builds the particle buffers. Sunflower particles store only *where on which petal / bract / seed*
// they live (u, v); the GPU evaluates the surface every frame, so blooming and wind move whole
// petals coherently - particles never scatter. The brown disc is a golden-angle (Fibonacci) spiral.
import * as THREE from 'three'
import { FLOWERS, LEAVES, rng, stemCurve } from './layout'

export const PER_FLOWER = 11000
export const NSEED = 560 // seeds in the disc - must match NSEED in the shader
const RAYS = 21          // ray petals per row (two rows -> 42)
const BRACTS = 30        // green bracts behind the head (three rows of 10)

const rayShape = (u) => Math.sin(Math.PI * Math.pow(u, 0.72))
const bractShape = (u) => Math.pow(Math.max(1 - u, 0), 0.8) * (0.55 + 0.45 * Math.min(1, u / 0.25))

export function buildSunflowers(density = 1) {
  const per = Math.round(PER_FLOWER * density)
  const n = Math.ceil(FLOWERS.length * per * 1.06) // headroom for per-petal rounding
  const A = (k) => new Float32Array(n * k)
  const at = { position: A(3), aRoseA: A(4), aRoseB: A(4), aRoseT: A(4), aPetal: A(4), aPetal2: A(4), aUV: A(4) }
  let o = 0
  const counts = []
  FLOWERS.forEach((r) => {
    const R = rng(1000 + r.id)
    const start = o
    // two rows of ray petals; the second row is offset by half a step and slightly shorter
    const rays = Array.from({ length: RAYS * 2 }, (_, i) => {
      const row = i < RAYS ? 0 : 1
      return {
        k: row,
        theta: ((i % RAYS) + row * 0.5) / RAYS * Math.PI * 2 + (R() - 0.5) * 0.12,
        L: (row ? 0.64 : 0.74) * (0.9 + R() * 0.2),
        W: (row ? 0.125 : 0.135) * (0.9 + R() * 0.2),
        r0: 0.23, jit: (R() - 0.5) * 14,
      }
    })
    const bracts = Array.from({ length: BRACTS }, (_, i) => {
      const row = i % 3
      return {
        k: row / 2,
        theta: (i / BRACTS) * Math.PI * 2 * 3 + row * 0.7 + (R() - 0.5) * 0.2,
        L: [0.34, 0.46, 0.58][row] * (0.9 + R() * 0.2),
        W: [0.1, 0.13, 0.15][row] * (0.9 + R() * 0.2),
        r0: [0.1, 0.18, 0.24][row], jit: (R() - 0.5) * 20,
      }
    })
    const rayArea = rays.map((p) => p.L * p.W)
    const bractArea = bracts.map((p) => p.L * p.W)
    const rayTotal = rayArea.reduce((a, b) => a + b, 0)
    const bractTotal = bractArea.reduce((a, b) => a + b, 0)
    const nRay = Math.round(per * 0.64), nBract = Math.round(per * 0.15)
    const nDisc = per - nRay - nBract
    const put = (pt, u, v, type) => {
      at.aRoseA.set([r.head.x, r.head.y, r.head.z, r.size], o * 4)
      at.aRoseB.set([r.axis.x, r.axis.y, r.axis.z, r.spin], o * 4)
      at.aRoseT.set([r.appear, r.bloom, r.dur, r.final], o * 4)
      at.aPetal.set([pt.theta, pt.k, pt.L, pt.W], o * 4)
      at.aPetal2.set([pt.r0, pt.jit, type, r.id], o * 4)
      at.aUV.set([u, v, R(), R()], o * 4)
      o++
    }
    const blades = (list, area, total, count, shape, type) =>
      list.forEach((p, i) => {
        const cnt = Math.round((count * area[i]) / total)
        for (let c = 0; c < cnt; c++) {
          let u, v
          if (c % 9 === 0) {
            // a share of particles traces the outline so every petal reads clearly
            u = 0.08 + R() * 0.92
            v = (R() < 0.5 ? -1 : 1) * (0.95 + R() * 0.05)
          } else {
            do { u = R() } while (R() > shape(u) + 0.05)
            v = R() * 2 - 1
          }
          put(p, u, v, type)
        }
      })
    blades(rays, rayArea, rayTotal, nRay, rayShape, 0)
    blades(bracts, bractArea, bractTotal, nBract, bractShape, 1)
    // seed disc: every seed index gets a small cluster of particles
    const disc = { theta: 0, k: 0, L: 0, W: 0, r0: 0, jit: 0 }
    for (let c = 0; c < nDisc; c++) put(disc, ((c % NSEED) + 0.5) / NSEED, R(), 2)
    counts.push(o - start)
  })
  for (const k in at) at[k] = at[k].slice(0, o * (at[k].length / n))
  return { attributes: at, count: o, perFlower: counts }
}

/* ---------------------------------------------------------------- foliage: leaves and stems */
export function buildFoliage(density = 1) {
  const recs = []
  const R = rng(4242)
  const roseInfo = (id) => (id < 0 ? [0, 0, 0, -1] : [FLOWERS[id].head.x, FLOWERS[id].head.y, FLOWERS[id].head.z, FLOWERS[id].appear])

  // leaves
  LEAVES.forEach((lf) => {
    const N = lf.normal.clone().normalize()
    const Dv = lf.dirv.clone().addScaledVector(N, -lf.dirv.dot(N)).normalize()
    const S = N.clone().cross(Dv).normalize()
    const Ll = 0.95 * lf.size, Wl = 0.5 * lf.size
    const fold = 0.35 + R() * 0.2, curl = 0.2 + R() * 0.25
    const cnt = Math.round(2800 * lf.size * lf.size * density)
    for (let c = 0; c < cnt; c++) {
      let u, v
      if (c % 10 === 0) { u = R(); v = (R() - 0.5) * 0.06 } // midrib
      else {
        do { u = R() } while (R() > Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.55))), 0.9) + 0.03)
        v = R() * 2 - 1
      }
      const w = Wl * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.55))), 0.9) * (1 + 0.05 * Math.sin(u * 40))
      const p = lf.base.clone().addScaledVector(Dv, u * Ll).addScaledVector(S, v * w)
        .addScaledVector(N, fold * Math.abs(v) * w * 0.4 - curl * u * u * Ll * 0.25)
      recs.push({ p, base: lf.base, rose: roseInfo(lf.rose), info: [0, lf.rose, lf.appear, lf.seed], param: [u, v, lf.rose < 0 ? 1 : 0.12, R()], n: N })
    }
  })

  // stems
  FLOWERS.forEach((r) => {
    const path = stemCurve(r)
    const cnt = Math.round(700 * density)
    const rad = 0.07
    const up = new THREE.Vector3(0, 0, 1)
    for (let c = 0; c < cnt; c++) {
      const s = R()
      const P = path.getPointAt(s), T = path.getTangentAt(s)
      const A = T.clone().cross(up).normalize(), B = T.clone().cross(A).normalize()
      const ang = R() * Math.PI * 2
      const nrm = A.clone().multiplyScalar(Math.cos(ang)).addScaledVector(B, Math.sin(ang))
      recs.push({ p: P.clone().addScaledVector(nrm, rad), base: P, rose: roseInfo(r.id), info: [1, r.id, r.appear, R()], param: [s, Math.cos(ang), s, R()], n: nrm })
    }
  })

  const n = recs.length
  const at = { position: new Float32Array(n * 3), aBase: new Float32Array(n * 3), aRose: new Float32Array(n * 4), aInfo: new Float32Array(n * 4), aParam: new Float32Array(n * 4), aNormal: new Float32Array(n * 3) }
  recs.forEach((q, i) => {
    q.p.toArray(at.position, i * 3)
    q.base.toArray(at.aBase, i * 3)
    at.aRose.set(q.rose, i * 4)
    at.aInfo.set(q.info, i * 4)
    at.aParam.set(q.param, i * 4)
    q.n.toArray(at.aNormal, i * 3)
  })
  return { attributes: at, count: n }
}

export function buildDust(count = 1800) {
  const R = rng(99)
  const pos = new Float32Array(count * 3), seed = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    pos.set([(R() - 0.5) * 16, -8 + R() * 18, -9 + R() * 12], i * 3)
    seed[i] = R()
  }
  return { position: pos, seed }
}
