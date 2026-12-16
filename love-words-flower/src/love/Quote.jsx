import { useEffect, useLayoutEffect, useRef } from 'react'
import { Billboard, Text } from '@react-three/drei'
import gsap from 'gsap'
import { quoteFontUrl } from './fonts'

// The closing line, set in real 3D SDF type with drei <Text> (troika-three-text).
export default function Quote({ visible, position = [0, -7.45, 0], onSynced }) {
  const ref = useRef()
  // opacity is owned by GSAP, not React props, so re-renders never reset it
  useLayoutEffect(() => {
    if (ref.current) ref.current.fillOpacity = 0
  }, [])
  useEffect(() => {
    const t = ref.current
    if (!t) return
    gsap.to(t, { fillOpacity: visible ? 1 : 0, duration: visible ? 2.4 : 0.4, ease: 'sine.inOut' })
  }, [visible])
  return (
    <Billboard position={position}>
      <Text
        ref={ref}
        font={quoteFontUrl}
        fontSize={0.36}
        lineHeight={1.25}
        letterSpacing={0.01}
        maxWidth={9}
        textAlign="center"
        anchorX="center"
        anchorY="middle"
        color="#ffe1ec"
        material-toneMapped={false}
        onSync={onSynced}
      >
        {'Love has no language,\nyet every language knows how to express it.'}
      </Text>
    </Billboard>
  )
}
