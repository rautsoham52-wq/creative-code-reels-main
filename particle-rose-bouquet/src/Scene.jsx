import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import * as THREE from 'three'
import Bouquet from './components/Bouquet'
import CameraRig from './components/CameraRig'
import { createTimeline } from './timeline'
import { DOME_C, DURATION } from './bouquet/layout'
import { exportVideo } from './exporter'

function Backdrop() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        depthWrite: false,
        depthTest: false,
        // screen-space quad: the glow stays behind the bouquet from every camera angle
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.9999, 1.0); }`,
        fragmentShader: `varying vec2 vUv; void main(){
          float d = length((vUv - vec2(0.5, 0.6)) * vec2(1.0, 0.62));
          vec3 c = mix(vec3(0.03, 0.003, 0.006), vec3(0.002, 0.0, 0.001), smoothstep(0.0, 0.5, d));
          gl_FragColor = vec4(c, 1.); }`,
      }),
    []
  )
  return <mesh material={mat} frustumCulled={false} renderOrder={-1}><planeGeometry /></mesh>
}

export default function Scene({ density, playId, paused, onStats, exportRequest, onExportProgress }) {
  const { size, viewport, gl } = useThree()
  const clock = useMemo(() => ({ t: 0, live: true, exporting: false }), [])
  const cam = useMemo(() => ({}), [])
  const uniforms = useMemo(
    () => ({
      uT: { value: 0 }, uWind: { value: 0.2 }, uDust: { value: 0 }, uSize: { value: 58 },
      uPxScale: { value: 1 }, uDomeC: { value: DOME_C.clone() },
    }),
    []
  )
  const tl = useMemo(() => createTimeline(clock, uniforms, cam), [playId])

  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const freeze = q.has('t') ? Number(q.get('t')) : null
    clock.live = freeze === null
    tl.seek(freeze === null ? 0 : Math.min(freeze, DURATION))
    if (freeze !== null && freeze > DURATION) clock.t = freeze
    if (freeze === null) tl.play()
    return () => tl.kill()
  }, [tl])

  useEffect(() => {
    if (clock.exporting) return
    paused ? tl.pause() : clock.live && tl.progress() < 1 && tl.play()
    clock.paused = paused
  }, [paused])

  // dot size follows the drawing-buffer height (designed for 1920 px)
  useFrame((_, dt) => {
    uniforms.uPxScale.value = (size.height * viewport.dpr) / 1920
    if (!clock.exporting && clock.live && !clock.paused && tl.progress() >= 1) clock.t += Math.min(dt, 0.05)
    uniforms.uT.value = clock.t
  }, -1)

  // frame-exact export
  const { advance, setFrameloop } = useThree()
  useEffect(() => {
    if (!exportRequest) return
    let cancelled = false
    ;(async () => {
      clock.exporting = true
      tl.pause()
      setFrameloop('never')
      try {
        await exportVideo({
          canvas: gl.domElement, fps: exportRequest.fps, duration: DURATION,
          renderAt: (t) => {
            tl.seek(Math.min(t, DURATION))
            if (t > DURATION) clock.t = t
            uniforms.uT.value = clock.t
            advance(performance.now())
          },
          onProgress: onExportProgress,
        })
      } catch (e) {
        console.error('export failed', e)
      }
      if (cancelled) return
      clock.exporting = false
      setFrameloop('always')
      onExportProgress(null)
      tl.seek(0).play()
    })()
    return () => { cancelled = true }
  }, [exportRequest])

  return (
    <>
      <color attach="background" args={['#020001']} />
      <Backdrop />
      <Bouquet uniforms={uniforms} density={density} onStats={onStats} />
      <CameraRig cam={cam} clock={clock} />
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur luminanceThreshold={0.7} luminanceSmoothing={0.25} intensity={0.32} radius={0.55} />
        <Vignette eskil={false} offset={0.32} darkness={0.7} />
      </EffectComposer>
    </>
  )
}
