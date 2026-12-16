import { useMemo } from 'react'
import * as THREE from 'three'
import { solidVertex, solidFragment, glowVertex, glowFragment } from '../shaders/wordShaders'

/**
 * The whole flower — stem, leaves, sepals, every petal and the spiral centre — is one
 * InstancedBufferGeometry of sentence quads, drawn in two passes. No flower mesh exists.
 */
export default function TypographyFlower({ atlas, flower, uniforms }) {
  const geometry = useMemo(() => {
    const base = new THREE.PlaneGeometry(1, 1, 8, 1)
    const g = new THREE.InstancedBufferGeometry()
    g.index = base.index
    g.setAttribute('position', base.getAttribute('position'))
    g.setAttribute('uv', base.getAttribute('uv'))
    const four = new Set(['iUV', 'iShape', 'iFrom', 'iColor', 'iMeta'])
    for (const [k, arr] of Object.entries(flower.attributes)) {
      g.setAttribute(k, new THREE.InstancedBufferAttribute(arr, four.has(k) ? 4 : 3))
    }
    g.instanceCount = flower.count
    return g
  }, [flower])

  const [solid, glow] = useMemo(() => {
    const u = { ...uniforms, uMap: { value: atlas.texture }, uAtlasSize: { value: new THREE.Vector2(atlas.canvas.width, atlas.canvas.height) } }
    return [
      new THREE.ShaderMaterial({ uniforms: u, vertexShader: solidVertex, fragmentShader: solidFragment, side: THREE.DoubleSide, alphaToCoverage: true }),
      new THREE.ShaderMaterial({
        uniforms: u, vertexShader: glowVertex, fragmentShader: glowFragment, side: THREE.DoubleSide,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    ]
  }, [uniforms, atlas])

  return (
    <group>
      <mesh geometry={geometry} material={solid} frustumCulled={false} renderOrder={1} />
      <mesh geometry={geometry} material={glow} frustumCulled={false} renderOrder={2} />
    </group>
  )
}
