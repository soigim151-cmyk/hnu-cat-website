import { useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import { Box3, BufferAttribute, Color, MathUtils, MeshLambertMaterial, Object3D, Vector3 } from 'three'

// 캠퍼스혁신파크(E) 3D 모델 — 지도 사진 위에 실제 입체로 올립니다.
// 원본(compressed-혁신파크.glb, 13MB)을 웹용으로 단순화한 파일 (약 0.7MB)
const URL = `${import.meta.env.BASE_URL}models/innovation-park.glb`

// 지도 위 위치·크기·방향 (그림 px 기준)
export const PARK = {
  px: 558, // 건물 바닥 중심 (지도 그림 좌표)
  py: 568,
  scale: 158, // 모델 1 = 그림 158px (주차장을 거의 채우는 크기)
  heightScale: 1.3, // 건물 높이만 조금 더 높게
  yaw: 90, // 위성사진처럼 두 동이 도로와 나란히 (세로)
  tilt: 38, // 깊이 지도의 땅 기울기와 같게 (그래야 바닥이 땅에 딱 붙음)
  lift: 0, // 바닥을 땅(깊이 지도 표면)에 붙임 (건물 자리 나무는 지도·깊이에서 지움)
}

// 색: 56주년 기념관 사진에서 뽑은 색 (베이지 지붕 · 회베이지 벽 · 짙은 청회색 창 · 남색 태양광)
const COLORS = {
  roof: new Color('#efe4d8'),
  wall: new Color('#d6cec5'),
  glass: new Color('#56646c'),
  soffit: new Color('#bebcb9'),
  pv: new Color('#24394c'),
}
// 층 높이 (모델 좌표): [y, 1=바닥 윗면 / 0=슬래브 아랫면] → 그 사이 벽면이 유리인지 판단
const LEVELS = [[-0.29,0],[-0.285,0],[-0.28,0],[-0.28,1],[-0.275,1],[-0.265,0],[-0.26,1],[-0.245,0],[-0.24,1],[-0.225,0],[-0.22,0],[-0.22,1],[-0.21,0],[-0.205,1],[-0.2,1],[-0.19,0],[-0.185,1],[-0.175,0],[-0.17,1],[-0.16,0],[-0.145,1],[-0.135,1],[-0.13,0],[-0.125,1],[-0.12,0],[-0.115,1],[-0.11,0],[-0.11,1],[-0.105,1],[-0.1,0],[-0.095,1],[-0.09,0],[-0.085,1],[-0.08,0],[-0.075,1],[-0.07,0],[-0.065,0],[-0.065,1],[-0.06,0],[-0.055,0],[-0.055,1],[-0.05,1],[-0.045,0],[-0.045,1],[-0.04,0],[-0.04,1],[-0.035,0],[-0.035,1],[-0.03,0],[-0.03,1],[-0.025,0],[-0.025,1],[-0.015,0],[-0.005,1],[0.0,1],[0.005,0],[0.005,1],[0.01,1],[0.015,0],[0.015,1],[0.02,1],[0.025,0],[0.025,1],[0.03,1],[0.035,0],[0.045,0],[0.06,1],[0.065,1],[0.07,0],[0.075,1],[0.08,0],[0.085,0],[0.09,1],[0.095,0],[0.1,1],[0.105,0],[0.11,1],[0.12,0],[0.14,1],[0.145,1],[0.155,0],[0.155,1],[0.16,1],[0.165,0],[0.17,0],[0.175,1],[0.18,0],[0.185,1],[0.19,0],[0.195,0],[0.21,1],[0.215,1],[0.22,1],[0.23,1],[0.235,1],[0.24,1]]

function paint(geometry) {
  const g = geometry.toNonIndexed()
  const p = g.attributes.position
  const nrm = g.attributes.normal
  // 벽면 그림자를 수평 방향으로만 → 층마다 생기는 명암 줄무늬를 뭉갬
  const v = new Vector3()
  for (let i = 0; i < nrm.count; i++) {
    v.fromBufferAttribute(nrm, i)
    if (v.y < 0.59) {
      v.y = 0
      if (v.lengthSq() < 0.01) v.set(0, 0, 1)
      v.normalize()
      nrm.setXYZ(i, v.x, v.y, v.z)
    }
  }
  const col = new Float32Array(p.count * 3)
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), e1 = new Vector3(), e2 = new Vector3(), n = new Vector3()
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1)
    c.fromBufferAttribute(p, i + 2)
    n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).normalize()
    const cy = (a.y + b.y + c.y) / 3
    const cx = (a.x + b.x + c.x) / 3
    let k
    // 지붕이 아닌 층마다의 난간 윗면은 벽처럼 (층 줄무늬가 덜 보이게)
    const isRoof = (cx > 0.05 && cy > 0.225) || (cx < -0.05 && cy > 0.012) || (Math.abs(cx) <= 0.05 && cy > -0.1)
    if (n.y > 0.7 && !isRoof) {
      k = COLORS.wall
      for (let j = 0; j < 3; j++) nrm.setXYZ(i + j, -0.8, 0.6, 0)
    } else if (n.y > 0.7) {
      const pv = (cx < -0.05 && cy > 0.0225 && cy < 0.035) || (cx > 0.05 && cy > 0.2325 && cy < 0.25)
      k = pv ? COLORS.pv : COLORS.roof
    } else if (n.y < -0.7) k = COLORS.soffit
    else {
      let best = -1e9, typ = 0
      for (const [y, t] of LEVELS) if (y <= cy + 1e-4 && y > best) { best = y; typ = t }
      k = typ === 1 ? COLORS.glass : COLORS.wall
    }
    for (let j = 0; j < 3; j++) col.set([k.r, k.g, k.b], (i + j) * 3)
  }
  g.setAttribute('color', new BufferAttribute(col, 3))
  return g
}

export default function ParkModel({ position, tone }) {
  const { scene } = useGLTF(URL) // meshopt 압축도 자동으로 풀어 줌
  const { geometry, center, material } = useMemo(() => {
    let mesh = null
    scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o })
    const geometry = paint(mesh.geometry)
    geometry.applyMatrix4(mesh.matrixWorld) // 노드의 크기·위치 반영
    const box = new Box3().setFromBufferAttribute(geometry.attributes.position)
    const center = box.getCenter(new Vector3())
    center.y = box.min.y // 기준점 = 바닥 가운데
    const material = new MeshLambertMaterial({ vertexColors: true, toneMapped: false })
    // 지도와 같은 색감 (진한 파랑 ↔ 아이보리 2색에 원래 색 절반)
    material.onBeforeCompile = (s) => {
      s.uniforms.inkColor = { value: new Color(tone.ink) }
      s.uniforms.paperColor = { value: new Color(tone.paper) }
      s.uniforms.colorKeep = { value: tone.colorKeep } // 다른 건물과 같은 색감
      s.uniforms.halftone = { value: tone.halftone }
      s.uniforms.dotPx = { value: 4.0 }
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', 'uniform vec3 inkColor; uniform vec3 paperColor; uniform float colorKeep; uniform float halftone; uniform float dotPx;\nvoid main() {')
        .replace(
          '#include <opaque_fragment>',
          `#include <opaque_fragment>
          vec3 o = gl_FragColor.rgb;
          float l = smoothstep(0.06, 0.9, pow(dot(o, vec3(0.2126, 0.7152, 0.0722)), 1.0 / 2.2));
          // 지도와 같은 하프톤 점 무늬 (화면 기준 45° 격자)
          vec3 duo = mix(inkColor, paperColor, l);
          vec2 hp = mat2(0.7071, -0.7071, 0.7071, 0.7071) * (gl_FragCoord.xy / dotPx);
          float hd = length(fract(hp) - 0.5);
          float hr = sqrt(1.0 - l) * 0.62;
          float haa = fwidth(hd) * 1.2;
          vec3 dots = mix(paperColor, inkColor, 1.0 - smoothstep(hr - haa, hr + haa, hd));
          gl_FragColor.rgb = mix(mix(duo, dots, halftone), o, colorKeep);`,
        )
    }
    return { geometry, center, material }
  }, [scene, tone])

  // 빛: 지도 사진처럼 오른쪽 위에서 (모델 기준 방향을 기울인 각도만큼 돌려서 월드 방향으로)
  const t = MathUtils.degToRad(PARK.tilt)
  const sky = [0, Math.cos(t), Math.sin(t)]
  const sun = new Vector3(0.5, 2 * Math.cos(t) - 0.6 * Math.sin(t), 2 * Math.sin(t) + 0.6 * Math.cos(t)).normalize()
  const target = useMemo(() => new Object3D(), [])
  const [x, y, z] = position
  return (
    <>
      <primitive object={target} position={position} />
      <hemisphereLight args={['#ffffff', '#8899aa', 1.5]} position={sky} />
      <directionalLight target={target} position={[x + sun.x * 1000, y + sun.y * 1000, z + sun.z * 1000]} intensity={2.2} />
    <group position={position} rotation={[t, 0, 0]}>
      <group rotation={[0, MathUtils.degToRad(PARK.yaw), 0]} scale={[PARK.scale, PARK.scale * PARK.heightScale, PARK.scale]}>
        <mesh geometry={geometry} material={material} position={center.clone().negate()} raycast={() => null} />
      </group>
    </group>
    </>
  )
}

useGLTF.preload(URL)
