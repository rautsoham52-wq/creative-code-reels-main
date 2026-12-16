import { useMemo } from 'react'
import * as THREE from 'three'
import { buildRoses, buildFoliage, buildDust } from '../bouquet/particles'
import { roseVertex, foliageVertex, dotFragment, dustVertex, dustFragment } from '../shaders/bouquetShaders'

function geometryFrom(attributes, count) {
  const g = new THREE.BufferGeometry()
  for (const [k, arr] of Object.entries(attributes)) g.setAttribute(k, new THREE.BufferAttribute(arr, arr.length / count))
  return g
}

/** The whole bouquet = three THREE.Points draw calls (roses, foliage, dust). */
export default function Bouquet({ uniforms, density = 1, onStats }) {
  const parts = useMemo(() => {
    const roses = buildRoses(density)
    const foliage = buildFoliage(density)
    const dust = buildDust()
    onStats?.({ roses: roses.count, perRose: roses.perRose, foliage: foliage.count, dust: dust.seed.length })
    const dotMat = (vertexShader) =>
      new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader: dotFragment, alphaToCoverage: true, transparent: false })
    return {
      roses: { geometry: geometryFrom(roses.attributes, roses.count), material: dotMat(roseVertex) },
      foliage: { geometry: geometryFrom(foliage.attributes, foliage.count), material: dotMat(foliageVertex) },
      dust: {
        geometry: geometryFrom({ position: dust.position, seed: dust.seed }, dust.seed.length),
        material: new THREE.ShaderMaterial({ uniforms, vertexShader: dustVertex, fragmentShader: dustFragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      },
    }
  }, [uniforms, density])

  return (
    <group>
      <points geometry={parts.foliage.geometry} material={parts.foliage.material} frustumCulled={false} />
      <points geometry={parts.roses.geometry} material={parts.roses.material} frustumCulled={false} />
      <points geometry={parts.dust.geometry} material={parts.dust.material} frustumCulled={false} renderOrder={5} />
    </group>
  )
}
