// Frame-exact video export of the live WebGL canvas (1080×1920). Each frame is seeked on the
// timeline, rendered once, and encoded with WebCodecs H.264 into an MP4 (mp4-muxer).
// Fallback (no WebCodecs): real-time MediaRecorder capture.
import { Muxer, ArrayBufferTarget } from 'mp4-muxer'

function download(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

export async function exportVideo({ canvas, fps = 30, duration = 30, renderAt, onProgress = () => {} }) {
  const width = canvas.width, height = canvas.height
  const total = Math.round(duration * fps)
  if ('VideoEncoder' in window) {
    let codec = null
    for (const c of ['avc1.640034', 'avc1.640033', 'avc1.640028', 'avc1.4d0034']) {
      try {
        if ((await VideoEncoder.isConfigSupported({ codec: c, width, height, bitrate: 28e6, framerate: fps })).supported) { codec = c; break }
      } catch {}
    }
    if (codec) {
      const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width, height, frameRate: fps }, fastStart: 'in-memory' })
      let failure = null
      const enc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => (failure = e) })
      enc.configure({ codec, width, height, bitrate: 28e6, framerate: fps, latencyMode: 'quality' })
      for (let i = 0; i < total; i++) {
        if (failure) throw failure
        renderAt(i / fps)
        const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) })
        enc.encode(frame, { keyFrame: i % (fps * 2) === 0 })
        frame.close()
        while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 2))
        if (i % 2 === 0) { onProgress(i / total); await new Promise((r) => setTimeout(r, 0)) }
      }
      await enc.flush()
      muxer.finalize()
      download(new Blob([muxer.target.buffer], { type: 'video/mp4' }), `sunflower-bouquet-${width}x${height}-${fps}fps.mp4`)
      return
    }
  }
  const stream = canvas.captureStream(fps)
  const mime = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m))
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 28e6 })
  const chunks = []
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const stopped = new Promise((r) => (rec.onstop = r))
  rec.start(250)
  const t0 = performance.now()
  await new Promise((res) => {
    const tick = () => {
      const t = (performance.now() - t0) / 1000
      renderAt(Math.min(t, duration))
      onProgress(t / duration)
      t < duration ? requestAnimationFrame(tick) : res()
    }
    tick()
  })
  rec.stop()
  await stopped
  download(new Blob(chunks, { type: mime }), `sunflower-bouquet-${width}x${height}.${mime.includes('mp4') ? 'mp4' : 'webm'}`)
}
