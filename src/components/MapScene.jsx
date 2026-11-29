import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useThree } from '@react-three/fiber'
import { Html, OrbitControls } from '@react-three/drei'
import {
  Color,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  MathUtils,
  MOUSE,
  NearestFilter,
  NoColorSpace,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  TOUCH,
} from 'three'
import { BUILDINGS } from '../data/buildings.js'
import { BUILDING_NUMBERS } from '../data/buildingNumbers.js'
import gsap from 'gsap'
import { readMapAssets } from './mapAssets.js'
import ParkModel, { PARK } from './ParkModel.jsx'
import './MapMarkers.css'

const deg = MathUtils.degToRad

// ── 2.5D 지도 설정 ──────────────────────────────
const MAP = {
  fov: 30,
  cameraDistance: 3600, // 그림 픽셀 단위
  depthRange: 850, // 깊이 지도 흰색~검은색의 실제 거리 (클수록 입체감 ↑, 늘어짐 ↑)
  segments: [360, 171], // 그림을 나눈 격자 수 (클수록 높낮이가 촘촘)
  azimuthRange: deg(16), // 좌우 회전 ±16°
  // 상하 회전: 방향마다 다르게 (사진 한 장이라 위에서 내려다보는 쪽으로 많이 돌리면 건물이 뭉개짐)
  polarDown: deg(5), // 낮게 눕혀 보는 쪽 (자연스러움)
  polarUp: deg(3), // 위에서 내려다보는 쪽
  fill: 0.78, // 처음 화면에서 그림이 차지하는 비율
  maxZoom: 1.6, // 확대 한계 (처음 크기의 1.6배)
}
const OUTLINE_COLOR = '#0225ff'
// 지도 색감: 정문 일러스트(진한 파랑 하프톤)와 이어지도록
const TONE = {
  ink: '#0225ff', // 진한 파랑 (정문 잉크색)
  paper: '#f1edea', // 아이보리 (종이색)
  halftone: 0.35, // 점 무늬 세기 (0 = 매끈한 2색, 1 = 완전한 점 무늬)
  dotSize: 4, // 점 간격 (그림 px, 작을수록 섬세)
  colorKeep: 0.5, // 원래 사진 색을 남기는 정도 (0 = 완전 2색)
}
const NO_IDS = new Set()
const MARKER_IMG = `${import.meta.env.BASE_URL}images/marker_outline.png`
const MARKER_LIFT = 40 // 마커를 땅보다 카메라 쪽으로 띄우는 거리 (회전할 때 떠 있는 느낌)
const MARKER_DEPTH = 0.3 // 핀 끝이 가리키는 지점: 구역 위쪽 끝(0) ~ 아래쪽 끝(1) 사이
const OUTLINE_RADIUS = 4 // 외곽선 두께 (건물 위치 지도 픽셀 단위, 1칸 = 그림 2px)
const DRAG_THRESHOLD = 6

// 보이지 않지만 마우스·터치는 감지하는 재질
const INVISIBLE = new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })

// 가로 화면에서는 Figma처럼 지도를 화면 약간 아래쪽에 배치 (0.5 = 정중앙)
const verticalCenter = (aspect) => (aspect >= 1.2 ? 0.58 : 0.5)

function sampleDepth(depth, u, v) {
  // 이중선형 보간으로 부드럽게 읽기 (u, v: 0~1, v=0 이 그림 위쪽)
  const { width: w, height: h, data } = depth
  const x = Math.min(w - 1.001, Math.max(0, u * (w - 1)))
  const y = Math.min(h - 1.001, Math.max(0, v * (h - 1)))
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  const at = (xx, yy) => data[(yy * w + xx) * 4] / 255
  const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx
  const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx
  return top * (1 - fy) + bottom * fy
}

// 그림 크기의 판을 만들고, 각 점을 카메라 쪽으로 깊이만큼 당깁니다.
// 카메라에서 나가는 시선 방향으로만 움직이므로 처음 화면은 원본 그림과 똑같이 보입니다.
function makeReliefGeometry(width, height, depth, [sx, sy]) {
  const g = new PlaneGeometry(width, height, sx, sy)
  const pos = g.attributes.position
  const uv = g.attributes.uv
  const D = MAP.cameraDistance

  let mean = 0
  const n = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    n[i] = sampleDepth(depth, uv.getX(i), 1 - uv.getY(i))
    mean += n[i]
  }
  mean /= pos.count

  for (let i = 0; i < pos.count; i++) {
    const z = (n[i] - mean) * MAP.depthRange
    const t = z / D
    pos.setXYZ(i, pos.getX(i) * (1 - t), pos.getY(i) * (1 - t), z)
  }
  g.computeBoundingSphere()
  g.userData.mean = mean
  return g
}

// 카메라에 확대 배율과 확대 중심(마우스 위치)을 반영
function applyZoom(camera, z, size) {
  // 확대된 만큼만 옆으로 움직일 수 있게 제한 (지도가 화면 밖으로 사라지지 않도록)
  const limX = ((z.k - 1) * size.width) / 2
  const limY = ((z.k - 1) * size.height) / 2
  z.ox = Math.max(-limX, Math.min(limX, z.ox))
  z.oy = Math.max(-limY, Math.min(limY, z.oy))
  camera.zoom = z.base * z.k
  camera.setViewOffset(size.width, size.height, z.ox, -z.shift + z.oy, size.width, size.height)
  camera.updateProjectionMatrix()
}

// 마우스를 올렸을 때 마커 위에 뜨는 이름표 문구
const labelText = (b) => (b.number ? `${b.name} (${b.number}번)` : b.name)

// 그림 좌표(px) → 3D 위치 (판을 만들 때와 같은 방식)
function imageToWorld(px, py, width, height, depth, mean, lift = 0) {
  const n = sampleDepth(depth, px / width, py / height)
  const z = (n - mean) * MAP.depthRange + lift
  const t = z / MAP.cameraDistance
  return [(px - width / 2) * (1 - t), (height / 2 - py) * (1 - t), z]
}

// 건물 위치 지도에서 각 장소에 핀을 꽂을 좌표를 찾습니다 (그림 px)
function findMarkerAnchors(ids, width, height) {
  const { width: w, height: h, data } = ids
  const sx = width / w
  const sy = height / h
  return BUILDINGS.map((_, i) => {
    const id = i + 1
    let sumX = 0
    let count = 0
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4] === id) {
          sumX += x
          count++
        }
      }
    }
    if (!count) return null
    const cx = Math.round(sumX / count)
    // 가운데 열 근처(±3칸)에서 구역의 위·아래 끝을 찾고, 위에서 MARKER_DEPTH 만큼 내려온 지점
    let top = h
    let bottom = 0
    for (let x = Math.max(0, cx - 3); x <= Math.min(w - 1, cx + 3); x++) {
      for (let y = 0; y < h; y++) {
        if (data[(y * w + x) * 4] === id) {
          top = Math.min(top, y)
          bottom = Math.max(bottom, y)
        }
      }
    }
    const y = top + (bottom - top) * MARKER_DEPTH
    return { px: (cx + 0.5) * sx, py: (y + 0.5) * sy }
  })
}

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

// 그림을 그대로 그리고, 선택된 건물 영역 바깥 테두리에만 외곽선 색을 칠합니다.
const fragmentShader = /* glsl */ `
  uniform sampler2D map;
  uniform sampler2D idMap;
  uniform vec2 idTexel;
  uniform float activeId;
  uniform float radius;
  uniform vec3 outlineColor;
  uniform vec3 inkColor;    // 진한 파랑 (정문 잉크색)
  uniform vec3 paperColor;  // 아이보리 (배경)
  uniform vec2 imageSize;   // 그림 크기 (px)
  uniform float colorKeep;  // 원래 사진 색을 남기는 정도 (0~1)
  uniform float halftone;   // 하프톤 점 세기 (0~1)
  uniform float dotSize;    // 하프톤 점 간격 (그림 px)
  varying vec2 vUv;

  float idAt(vec2 uv) {
    return floor(texture2D(idMap, uv).r * 255.0 + 0.5);
  }

  void main() {
    vec4 color = texture2D(map, vUv);
    if (color.a < 0.5) discard;

    // ── 정문 일러스트처럼: 원래 색 대신 진한 파랑 점 + 아이보리 종이 (2색 하프톤) ──
    vec3 original = color.rgb;
    float lum = dot(original, vec3(0.2126, 0.7152, 0.0722));
    float l = smoothstep(0.06, 0.9, pow(lum, 1.0 / 2.2)); // 사람 눈 기준 밝기 + 대비
    // 1) 연속 톤: 어두울수록 파랑, 밝을수록 아이보리
    vec3 duo = mix(inkColor, paperColor, l);
    // 2) 하프톤 점: 어두울수록 큰 점 (가장 어두운 곳은 점이 이어져 면이 됨), 45° 격자
    vec2 p = vUv * imageSize / dotSize;
    p = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p;
    float d = length(fract(p) - 0.5);
    float r = sqrt(1.0 - l) * 0.62;
    float aa = fwidth(d) * 1.2;
    float dotMask = 1.0 - smoothstep(r - aa, r + aa, d);
    vec3 dots = mix(paperColor, inkColor, dotMask);
    // 점 무늬와 연속 톤을 섞어서 과하지 않게, 원래 색은 아주 조금만
    color.rgb = mix(duo, dots, halftone);
    color.rgb = mix(color.rgb, original, colorKeep);

    if (activeId > 0.5 && idAt(vUv) != activeId) {
      // 구역 바로 바깥은 흰 선, 그 바깥은 진한 파랑 선 (파란 점 무늬 위에서도 또렷하게)
      float nearInner = 0.0;
      float nearOuter = 0.0;
      for (int i = 0; i < 16; i++) {
        float a = float(i) * 0.3926991; // 2π / 16
        vec2 dir = vec2(cos(a), sin(a)) * idTexel;
        nearInner = max(nearInner, idAt(vUv + dir * radius * 0.45) == activeId ? 1.0 : 0.0);
        nearOuter = max(nearOuter, idAt(vUv + dir * radius) == activeId ? 1.0 : 0.0);
        nearOuter = max(nearOuter, idAt(vUv + dir * radius * 0.75) == activeId ? 1.0 : 0.0);
      }
      if (nearInner > 0.5) color.rgb = vec3(1.0);
      else if (nearOuter > 0.5) color.rgb = outlineColor;
    }

    gl_FragColor = vec4(color.rgb, 1.0);
    #include <colorspace_fragment>
  }
`

export default function MapScene({
  onReady,
  onDragChange,
  dragging,
  onSelectBuilding,
  onPointingChange,
  showNumbers = false, // 건물 번호 표시 켜기/끄기
  nextId = null, // 스토리상 지금 가야 할 장소
  doneIds = NO_IDS, // 이야기를 끝낸 장소
  onLockedClick, // 아직 갈 수 없는 장소를 눌렀을 때
}) {
  // 순서가 아닌 장소는 잠김 (끝낸 장소는 다시 볼 수 있음)
  const isLocked = (b) => b && b.id !== nextId && !doneIds.has(b.id)
  const assets = readMapAssets()
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)
  const controlsRef = useRef(null)
  const pickRef = useRef(null)
  // 확대 상태: k = 배율 (1 ~ MAP.maxZoom), ox/oy = 확대 중심 이동(px), shift = 지도 세로 위치 보정
  const zoomRef = useRef({ base: 1, k: 1, target: 1, ox: 0, oy: 0, shift: 0, anchor: null })
  const raycaster = useThree((s) => s.raycaster)

  const width = assets.image.naturalWidth
  const height = assets.image.naturalHeight

  const geometry = useMemo(
    () => makeReliefGeometry(width, height, assets.depth, MAP.segments),
    [assets, width, height],
  )
  // 클릭 판정용 (같은 모양, 더 성긴 격자 → 빠름)
  const pickGeometry = useMemo(
    () => makeReliefGeometry(width, height, assets.depth, [90, 43]),
    [assets, width, height],
  )

  // 건물 번호 위치 (땅에서 조금만 띄움)
  const numberSpots = useMemo(() => {
    const mean = geometry.userData.mean
    return BUILDING_NUMBERS.map((b) => imageToWorld(b.px, b.py, width, height, assets.depth, mean, 12))
  }, [assets, width, height, geometry])

  // 캠퍼스혁신파크 3D 모델 위치 (건물 아래쪽이 땅에 닿도록 띄움)
  const parkSpot = useMemo(
    () => imageToWorld(PARK.px, PARK.py, width, height, assets.depth, geometry.userData.mean, PARK.lift),
    [assets, width, height, geometry],
  )

  const markers = useMemo(() => {
    const mean = geometry.userData.mean
    return findMarkerAnchors(assets.ids, width, height).map((a) =>
      a ? imageToWorld(a.px, a.py, width, height, assets.depth, mean, MARKER_LIFT) : null,
    )
  }, [assets, width, height, geometry])

  const material = useMemo(() => {
    const map = new Texture(assets.image)
    map.colorSpace = SRGBColorSpace
    map.minFilter = LinearMipmapLinearFilter
    map.anisotropy = gl.capabilities.getMaxAnisotropy()
    map.needsUpdate = true

    const idMap = new Texture(assets.ids)
    idMap.colorSpace = NoColorSpace
    idMap.minFilter = NearestFilter
    idMap.magFilter = NearestFilter
    idMap.generateMipmaps = false
    idMap.needsUpdate = true

    return new ShaderMaterial({
      uniforms: {
        map: { value: map },
        idMap: { value: idMap },
        idTexel: { value: [1 / assets.ids.width, 1 / assets.ids.height] },
        activeId: { value: 0 },
        radius: { value: OUTLINE_RADIUS },
        outlineColor: { value: new Color(OUTLINE_COLOR) },
        inkColor: { value: new Color(TONE.ink) },
        paperColor: { value: new Color(TONE.paper) },
        imageSize: { value: [assets.image.naturalWidth, assets.image.naturalHeight] },
        colorKeep: { value: TONE.colorKeep },
        halftone: { value: TONE.halftone },
        dotSize: { value: TONE.dotSize },
      },
      vertexShader,
      fragmentShader,
    })
  }, [assets, gl])

  // ── 화면 크기에 맞춰 카메라 배치 ──
  useLayoutEffect(() => {
    const aspect = size.width / size.height
    const c = verticalCenter(aspect)
    const D = MAP.cameraDistance
    const halfH = D * Math.tan(deg(MAP.fov) / 2) // zoom 1 일 때 판 위치에서 보이는 높이의 절반
    // 회전했을 때도 잘리지 않도록 약간 여유를 둠
    const margin = 1.06
    const roomV = Math.min(c, 1 - c) * 2 * 0.96 // 세로로 쓸 수 있는 비율
    const zoomW = (2 * halfH * aspect * MAP.fill) / (width * margin)
    const zoomH = (2 * halfH * roomV) / (height * margin)

    camera.fov = MAP.fov
    camera.near = D / 20
    camera.far = D * 4
    zoomRef.current.base = Math.min(zoomW, zoomH)
    zoomRef.current.shift = (c - 0.5) * size.height
    camera.position.set(0, 0, D)
    camera.lookAt(0, 0, 0)
    applyZoom(camera, zoomRef.current, size)

    const controls = controlsRef.current
    if (controls) {
      controls.target.set(0, 0, 0)
      controls.update()
    }
    invalidate()
  }, [camera, size, width, height, invalidate])

  // ── 건물 hover / 클릭 ──
  const [hovered, setHovered] = useState(0) // 건물 번호 (0 = 없음)
  const [armed, setArmed] = useState(0) // 터치: 첫 탭으로 강조된 건물
  const [selected, setSelected] = useState(0)
  const lockedNum = (n) => n > 0 && isLocked(BUILDINGS[n - 1])
  const hoverOk = lockedNum(hovered) ? 0 : hovered
  const active = dragging ? selected : hoverOk || armed || selected

  useEffect(() => {
    material.uniforms.activeId.value = active
    onPointingChange?.(!dragging && hoverOk > 0)
    invalidate()
  }, [active, hoverOk, dragging, material, onPointingChange, invalidate])

  // 마우스 판정은 넓힌 지도(hover)로 → 구역 근처만 가도 반응
  const idAtUv = (uv) => {
    if (!uv) return 0
    const { width: w, height: h, data } = assets.hover
    const x = Math.min(w - 1, Math.max(0, Math.floor(uv.x * w)))
    const y = Math.min(h - 1, Math.max(0, Math.floor((1 - uv.y) * h)))
    return data[(y * w + x) * 4]
  }

  const handleClick = (e) => {
    if (e.delta > DRAG_THRESHOLD) return
    const id = idAtUv(e.uv)
    if (!id) {
      setArmed(0)
      return
    }
    e.stopPropagation()
    if (isLocked(BUILDINGS[id - 1])) {
      setArmed(0)
      onLockedClick?.(BUILDINGS[id - 1])
      return
    }
    if (e.pointerType !== 'mouse' && armed !== id) {
      setArmed(id)
      return
    }
    setArmed(0)
    setSelected(id)
    onSelectBuilding?.(BUILDINGS[id - 1])
  }

  // ── 확대/축소: 마우스가 지도 위에 있을 때만 휠로 확대·축소 (마우스 위치를 중심으로)
  //    지도 바깥 빈 곳에서 휠을 굴리면 평소처럼 아래 페이지로 스크롤
  //    휴대폰은 두 손가락 벌리기/오므리기
  useEffect(() => {
    const el = gl.domElement.parentElement ?? gl.domElement // 마커 위에서도 휠이 먹도록 캔버스를 감싼 상자에
    const z = zoomRef.current

    // 화면 좌표에 지도 그림이 있는지 (투명한 곳이면 false)
    const overMap = (clientX, clientY) => {
      const mesh = pickRef.current
      if (!mesh) return false
      const rect = gl.domElement.getBoundingClientRect()
      raycaster.setFromCamera(
        { x: ((clientX - rect.left) / rect.width) * 2 - 1, y: -((clientY - rect.top) / rect.height) * 2 + 1 },
        camera,
      )
      const hit = raycaster.intersectObject(mesh)[0]
      if (!hit?.uv) return false
      const { width: w, height: h, data } = assets.alpha
      const x = Math.min(w - 1, Math.max(0, Math.floor(hit.uv.x * w)))
      const y = Math.min(h - 1, Math.max(0, Math.floor((1 - hit.uv.y) * h)))
      return data[(y * w + x) * 4 + 3] > 128
    }

    // (clientX, clientY) 지점을 고정한 채로 배율을 target 으로
    const zoomTo = (target, clientX, clientY) => {
      const rect = gl.domElement.getBoundingClientRect()
      const sx = clientX - rect.left - rect.width / 2
      const sy = clientY - rect.top - rect.height / 2
      // 지금 배율에서 그 지점이 가리키는 "배율 1 기준 좌표"
      z.anchor = { sx, sy, wx: (sx + z.ox) / z.k, wy: (sy + z.oy) / z.k }
      z.target = Math.min(MAP.maxZoom, Math.max(1, target))
      gsap.to(z, {
        k: z.target,
        duration: 0.45,
        ease: 'power3.out',
        overwrite: true,
        onUpdate: () => {
          const a = z.anchor
          z.ox = z.k * a.wx - a.sx
          z.oy = z.k * a.wy - a.sy
          applyZoom(camera, z, size)
          invalidate()
        },
      })
    }

    const onWheel = (e) => {
      const onMarker = e.target.closest?.('.map-marker')
      if (!onMarker && !overMap(e.clientX, e.clientY)) return // 지도 바깥 → 페이지 스크롤
      e.preventDefault() // 지도 위 → 확대·축소만 (아래 페이지로 넘어가지 않음)
      const unit = e.deltaMode === 1 ? 16 : 1
      zoomTo(z.target * Math.exp(-e.deltaY * unit * 0.0015), e.clientX, e.clientY)
    }

    let pinch = null
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    const mid = (t) => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2]
    const onTouchStart = (e) => {
      if (e.touches.length === 2) pinch = { d: dist(e.touches), k: z.target }
    }
    const onTouchMove = (e) => {
      if (!pinch || e.touches.length !== 2) return
      e.preventDefault()
      const [mx, my] = mid(e.touches)
      zoomTo(pinch.k * (dist(e.touches) / pinch.d), mx, my)
    }
    const onTouchEnd = (e) => {
      if (e.touches.length < 2) pinch = null
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
      gsap.killTweensOf(z)
    }
  }, [gl, camera, invalidate, raycaster, assets, size])


  useEffect(() => {
    onReady?.()
  }, [onReady])

  return (
    <>
      <mesh geometry={geometry} material={material} raycast={() => null} />
      <Suspense fallback={null}>
        <ParkModel position={parkSpot} tone={TONE} />
      </Suspense>
      <mesh
        ref={pickRef}
        geometry={pickGeometry}
        material={INVISIBLE}
        onPointerMove={(e) => {
          if (e.pointerType !== 'mouse') return
          setHovered(idAtUv(e.uv))
        }}
        onPointerLeave={() => setHovered(0)}
        onClick={handleClick}
      />
      {/* 건물 번호: 켰을 때만, 드래그 중엔 흐리게. 마커·클릭을 가리지 않도록 마커보다 아래 층 */}
      {showNumbers &&
        BUILDING_NUMBERS.map((b, i) => (
          <Html key={`no-${b.no}`} position={numberSpots[i]} zIndexRange={[3, 0]}>
            <span className={`map-no${dragging ? ' is-faint' : ''}`} style={{ '--i': i }} title={b.name}>
              <span className={`map-no__num${b.letter ? ' is-letter' : ''}`}>{b.no}</span>
              <span className="map-no__name">{b.name}</span>
            </span>
          </Html>
        ))}

      {/* 장소 마커: 각 구역 위에 떠 있고, 누르면 그 장소를 선택 */}
      {markers.map((position, i) => {
        if (!position) return null
        const b = BUILDINGS[i]
        const locked = isLocked(b)
        const state = b.id === nextId ? ' is-next' : doneIds.has(b.id) ? ' is-done' : locked ? ' is-locked' : ''
        return (
          <Html key={BUILDINGS[i].id} position={position} zIndexRange={[5, 0]}>
            <button
              type="button"
              className={`map-marker${state}${active === i + 1 ? ' is-active' : ''}${
                hovered === i + 1 || armed === i + 1 ? ' is-hovered' : ''
              }`}
              aria-disabled={locked || undefined}
              style={{ '--bob-delay': `${i * -0.45}s` }}
              aria-label={`${b.name}${locked ? ' (잠김)' : b.id === nextId ? ' (다음 장소)' : ''}`}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(i + 1)}
              onPointerLeave={() => setHovered(0)}
              onFocus={() => setHovered(i + 1)}
              onBlur={() => setHovered(0)}
              onClick={() => {
                setArmed(0)
                if (locked) return onLockedClick?.(b)
                setSelected(i + 1)
                onSelectBuilding?.(b)
              }}
            >
              {/* 이름표와 핀이 함께 둥실거림 */}
              <span className="map-marker__float">
                <span className="map-marker__label" aria-hidden="true">
                  {b.id === nextId && <span className="map-marker__next">{doneIds.size ? 'NEXT' : 'START'}</span>}
                  {locked && <LockIcon />}
                  {labelText(b)}
                </span>
                {b.id === nextId && <span className="map-marker__ring" aria-hidden="true" />}
                <img className="map-marker__pin" src={MARKER_IMG} alt="" draggable="false" />
                {doneIds.has(b.id) && (
                  <span className="map-marker__check" aria-hidden="true">
                    ✓
                  </span>
                )}
              </span>
            </button>
          </Html>
        )
      })}

      <OrbitControls
        ref={controlsRef}
        target={[0, 0, 0]}
        enableRotate
        enableZoom={false}
        enablePan={false}
        enableDamping
        dampingFactor={0.06}
        rotateSpeed={0.45}
        autoRotate={false}
        minAzimuthAngle={-MAP.azimuthRange}
        maxAzimuthAngle={MAP.azimuthRange}
        minPolarAngle={Math.PI / 2 - MAP.polarUp}
        maxPolarAngle={Math.PI / 2 + MAP.polarDown}
        mouseButtons={{ LEFT: MOUSE.ROTATE, MIDDLE: null, RIGHT: null }}
        touches={{ ONE: TOUCH.ROTATE, TWO: null }}
        onStart={() => onDragChange?.(true)}
        onEnd={() => onDragChange?.(false)}
      />
    </>
  )
}

function LockIcon() {
  return (
    <svg className="map-marker__lock" viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true">
      <path d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V7a3 3 0 0 0-6 0z" />
    </svg>
  )
}
