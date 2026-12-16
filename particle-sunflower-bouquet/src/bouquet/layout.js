// Composition of the bouquet: 31 sunflowers + 5 buds on a rounded dome, foliage between and around them,
// stems converging into a hand-tied bundle. All numbers are world units (y up, camera on +z).
import * as THREE from 'three'

export const DURATION = 30
export const DOME_C = new THREE.Vector3(0, 1.5, -2.6) // centre of the bouquet's dome
export const DOME_R = 3.55
export const BUNDLE = new THREE.Vector3(0.05, -2.7, -1.3) // where the stems gather
export const STEM_END_Y = -7.2

export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const D = Math.PI / 180
const dir = (polar, az) => new THREE.Vector3(Math.sin(polar * D) * Math.cos(az * D), Math.sin(polar * D) * Math.sin(az * D), Math.cos(polar * D))

/**
 * Each sunflower: direction on the dome (polar from the viewer, azimuth: 90 = up), size, timing.
 * appear: particles start gathering; bloom/dur: opening; final: how open it ends (1 = full bloom).
 */
const R = rng(2026)
const j = (a) => (R() - 0.5) * 2 * a
// rings on the dome: [polar angle from the viewer, count, size]; 31 sunflowers that bloom + 5 buds = 36
const RINGS = [[0, 1, 0.86], [23, 6, 0.84], [45, 11, 0.8], [66, 13, 0.76]]
const spec = []
{
  let n = 0
  const TOTAL = 31
  RINGS.forEach(([p, count, size], ri) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * 360 + ri * 17 + 90
      // story order: centre first, then outward; within a ring alternate sides
      const order = n / (TOTAL - 1)
      const appear = n === 0 ? 0.4 : 1.4 + order * 14.2 + j(0.4)
      const bloom = 17 + ri * 1.25 + R() * 1.6
      const half = (ri === 2 && i % 4 === 1) || (ri === 3 && i % 5 === 2)
      spec.push({ p, a, size, appear, bloom, dur: 5.6 - ri * 0.4 + j(0.5), final: half ? 0.6 : 1 })
      n++
    }
  })
  // buds tucked into the gaps between rings
  ;[[34, 60], [34, 240], [56, 150], [56, 330], [76, 90]].forEach(([p, a], i) =>
    spec.push({ p, a, size: 0.38, appear: [3.2, 4.6, 11.5, 13.0, 14.6][i], bloom: 21 + i * 0.5, dur: 3, final: [0.18, 0.3, 0.24, 0.4, 0.2][i] }))
}

export const FLOWERS = spec.map((s, id) => {
  const d = dir(s.p + j(3), s.a + j(4)).normalize()
  const head = DOME_C.clone().addScaledVector(d, DOME_R * (s.size < 0.45 ? 0.95 : 1))
  // every sunflower turns a little: some to the left/right, some upward
  const axis = d.clone().add(new THREE.Vector3(j(0.18), j(0.12) + 0.06, j(0.08))).normalize()
  return { id, ...s, size: s.size * (1 + j(0.06)), head, axis, spin: R() * Math.PI * 2, tone: 0.86 + R() * 0.26 }
})

/** Leaves: peeking out between sunflowers on the dome, plus a larger collar around the bundle. */
export const LEAVES = []
{
  const L = rng(77)
  const gaps = [
    ...Array.from({ length: 6 }, (_, i) => [12, i * 60 + 30]),
    ...Array.from({ length: 10 }, (_, i) => [34, i * 36 + 8]),
    ...Array.from({ length: 12 }, (_, i) => [56, i * 30 + 20]),
    ...Array.from({ length: 12 }, (_, i) => [77, i * 30 + 5]),
  ]
  gaps.forEach(([p, a], i) => {
    const d = dir(p + (L() - 0.5) * 6, a + (L() - 0.5) * 10).normalize()
    const base = DOME_C.clone().addScaledVector(d, DOME_R * (p > 70 ? 0.93 : 0.84))
    // the leaf lies roughly along the dome surface, pointing away from the centre of the picture
    const out = new THREE.Vector3(d.x, d.y, 0).normalize()
    if (!isFinite(out.x)) out.set(Math.cos(a * D), Math.sin(a * D), 0)
    const tip = out.clone().multiplyScalar(0.8).addScaledVector(d, 0.55).normalize()
    LEAVES.push({ id: i, base, dirv: tip, normal: d, size: p > 70 ? 0.85 + L() * 0.25 : p < 20 ? 0.4 + L() * 0.1 : 0.5 + L() * 0.18, appear: 5.5 + L() * 9 + (p > 60 ? 2 : 0), seed: L(), rose: nearestRose(base) })
  })
  // collar of larger leaves around the bundle, under the dome
  for (let i = 0; i < 7; i++) {
    const a = (205 + i * 21) * D
    const base = new THREE.Vector3(BUNDLE.x + Math.cos(a) * 0.35, BUNDLE.y + 1.25 + Math.sin(a) * 0.2, BUNDLE.z - 0.2 + L() * 0.3)
    const dv = new THREE.Vector3(Math.cos(a) * 0.85, Math.sin(a) * 0.5 - 0.15, 0.25).normalize()
    LEAVES.push({ id: LEAVES.length, base, dirv: dv, normal: new THREE.Vector3(0, 0.35, 1).normalize(), size: 0.7 + L() * 0.2, appear: 7 + L() * 6, seed: L(), rose: -1 })
  }
}
function nearestRose(p) {
  let best = 0, bd = 1e9
  FLOWERS.forEach((r) => {
    const d = r.head.distanceTo(p)
    if (d < bd) { bd = d; best = r.id }
  })
  return best
}

/** Stem guide for a sunflower: from under its head, back into the bouquet, through the bundle, down. */
export function stemCurve(r) {
  const p0 = r.head.clone().addScaledVector(r.axis, -0.12 * r.size)
  const p1 = p0.clone().addScaledVector(r.axis, -1.6)
  const p2 = BUNDLE.clone().add(new THREE.Vector3((r.head.x - BUNDLE.x) * 0.18, 1.2, 0))
  const p3 = BUNDLE.clone().add(new THREE.Vector3((r.head.x - BUNDLE.x) * 0.04, 0, (r.head.z - BUNDLE.z) * 0.04))
  const end = new THREE.Vector3(-(r.head.x - BUNDLE.x) * 0.12, STEM_END_Y, BUNDLE.z + (r.id % 3) * 0.1)
  const a = new THREE.CubicBezierCurve3(p0, p1, p2, p3)
  const b = new THREE.CubicBezierCurve3(p3, p3.clone().add(p3.clone().sub(p2).multiplyScalar(0.5)), end.clone().add(new THREE.Vector3(0, 1.6, 0)), end)
  const path = new THREE.CurvePath()
  path.add(a)
  path.add(b)
  return path
}
