import gsap from 'gsap'
import { DURATION } from './bouquet/layout'

/**
 * Master 30 s timeline (GSAP). It drives the story clock that every particle reads (uT),
 * the wind and dust intensity, and the cinematic camera.
 *   0–5   a few tiny buds gather          5–11  more buds, stems, leaves
 *   11–17 the bouquet expands              17–25 sunflowers bloom, each on its own schedule
 *   25–30 full bouquet, wind, slow orbit
 */
export function createTimeline(clock, uniforms, cam) {
  clock.t = 0
  uniforms.uWind.value = 0.2
  uniforms.uDust.value = 0
  Object.assign(cam, { m: 1.6, az: -8, el: 5, ty: 1.2 })
  const tl = gsap.timeline({ paused: true, defaults: { ease: 'sine.inOut' } })
  tl.to(clock, { t: DURATION, duration: DURATION, ease: 'none' }, 0)
    .to(uniforms.uDust, { value: 1, duration: 5 }, 0)
    .to(uniforms.uWind, { value: 1, duration: 4 }, 24)
    .to(cam, { m: 1.22, az: -20, el: 9, ty: 0.9, duration: 11 }, 0)
    .to(cam, { m: 1.02, az: -30, el: 13, ty: 1.1, duration: 6 }, 11)
    .to(cam, { m: 0.98, az: 14, el: 11, ty: 1.0, duration: 8 }, 17)
    .to(cam, { m: 1.0, az: 26, el: 7, ty: 1.0, duration: 5 }, 25)
  return tl
}
