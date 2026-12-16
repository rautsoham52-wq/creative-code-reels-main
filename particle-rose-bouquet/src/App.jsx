import { useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import Scene from './Scene'

/*
  Portrait 1080×1920 stage, always rendered at exactly that resolution (scaled to fit the window).
  No text on screen. Hidden keys:  E export MP4 (30 fps)   R restart   Space pause   F fullscreen
  URL:  ?t=21 freeze at 21 s    ?q=0.5 particle density (1 = full)
*/
function useStage() {
  const calc = () => {
    let h = window.innerHeight, w = (h * 9) / 16
    if (w > window.innerWidth) { w = window.innerWidth; h = (w * 16) / 9 }
    return { w: Math.floor(w), h: Math.floor(h), dpr: 1920 / Math.floor(h) }
  }
  const [s, set] = useState(calc)
  useEffect(() => {
    const on = () => set(calc())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return s
}

export default function App() {
  const stage = useStage()
  const q = new URLSearchParams(window.location.search)
  const density = q.has('q') ? Number(q.get('q')) : 1
  const [playId, setPlayId] = useState(0)
  const [paused, setPaused] = useState(false)
  const [exportReq, setExportReq] = useState(null)
  const [progress, setProgress] = useState(null)

  useEffect(() => {
    const on = (e) => {
      if (e.code === 'Space') { e.preventDefault(); setPaused((p) => !p) }
      else if (e.key === 'r' || e.key === 'R') { setPaused(false); setPlayId((n) => n + 1) }
      else if (e.key === 'f' || e.key === 'F') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()
      else if ((e.key === 'e' || e.key === 'E') && progress === null) { setProgress(0); setExportReq({ fps: q.has('xfps') ? Number(q.get('xfps')) : e.shiftKey ? 60 : 30, id: Date.now() }) }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [progress])

  return (
    <div className="stage">
      <div style={{ width: stage.w, height: stage.h }}>
        <Canvas
          dpr={stage.dpr}
          gl={{ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }}
          camera={{ fov: 38, near: 0.1, far: 200, position: [0, 1, 30] }}
        >
          <Scene
            key={playId}
            density={density}
            playId={playId}
            paused={paused}
            exportRequest={exportReq}
            onExportProgress={setProgress}
            onStats={(s) => { window.__bouquetStats = s; console.info('[bouquet]', s.roses + s.foliage + s.dust, 'particles', s) }}
          />
        </Canvas>
      </div>
      {progress !== null && <div className="progress" style={{ transform: `scaleX(${progress})` }} />}
    </div>
  )
}
