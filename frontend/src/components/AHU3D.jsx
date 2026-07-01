import { useRef, useMemo } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Html, Edges, Grid } from '@react-three/drei'
import * as THREE from 'three'

// =========================================================================
// AHU3D - 공조기 단면(cutaway) 3D 모델
// 시뮬레이터 포인트값을 실시간으로 시각화:
//   팬 회전 ∝ fanSpeed / 냉각·가열코일 색 ∝ 밸브개도·온도
//   필터 막힘 ∝ filterDP / 공기흐름 파티클 ∝ airflow / 알람 부위 글로우
// 공기 흐름축 = +X (왼쪽 외기 → 오른쪽 급기)
// =========================================================================

// 알람 key → 강조할 3D 부위 매핑
const ALARM_PART = {
  supplyTempHigh: 'coolCoil',
  supplyTempLow:  'heatCoil',
  humidityHigh:   'humid',
  humidityLow:    'humid',
  filterDPHigh:   'filter',
  fanFault:       'fan',
  roomTempHigh:   'room',
  roomTempLow:    'room',
}

function clamp01(v) { return Math.min(1, Math.max(0, v)) }

// 온도 → 색상 (18°↓ 파랑 · 23° 초록 · 28°↑ 빨강)
function tempColor(t) {
  const cold = new THREE.Color('#3b82f6')
  const good = new THREE.Color('#22c55e')
  const hot = new THREE.Color('#ef4444')
  if (t <= 23) return cold.clone().lerp(good, clamp01((t - 18) / 5))
  return good.clone().lerp(hot, clamp01((t - 23) / 5))
}

// ── 댐퍼 (회전 블레이드) ──────────────────────────────────────────────────
// rotation/scale 로 수직 덕트(환기) 등 다양한 방향에 배치 가능
function Damper({ position, open, rotation = [0, 0, 0], scale = 1, color = '#7d93b8' }) {
  // open 0~1 → 블레이드 각도 (0=닫힘 세로, 1=열림 수평)
  const angle = (1 - clamp01(open)) * Math.PI / 2
  const blades = [-1.1, -0.37, 0.37, 1.1]
  return (
    <group position={position} rotation={rotation} scale={scale}>
      {blades.map((y, i) => (
        <mesh key={i} position={[0, y, 0]} rotation={[angle, 0, 0]}>
          <boxGeometry args={[0.12, 0.62, 2.4]} />
          <meshStandardMaterial color={color} metalness={0.7} roughness={0.4} />
        </mesh>
      ))}
    </group>
  )
}

// ── 필터 (막힘 정도에 따라 색·강조) ──────────────────────────────────────
function Filter({ position, clog, alarm }) {
  const ref = useRef()
  // clog 0~1 : 깨끗(연파랑) → 막힘(갈색)
  const color = useMemo(() => {
    const clean = new THREE.Color('#9fd8e8')
    const dirty = new THREE.Color('#6b5638')
    return clean.clone().lerp(dirty, clamp01(clog))
  }, [clog])
  useFrame((state) => {
    if (!ref.current) return
    const t = state.clock.elapsedTime
    ref.current.emissiveIntensity = alarm ? 0.5 + 0.4 * Math.sin(t * 6) : 0.05
  })
  return (
    <group position={position}>
      <mesh>
        <boxGeometry args={[0.35, 2.9, 2.7]} />
        <meshStandardMaterial
          ref={ref}
          color={color}
          emissive={alarm ? '#ef4444' : '#000000'}
          roughness={0.95}
          transparent
          opacity={0.92}
        />
      </mesh>
      {/* 필터 프레임 격자 */}
      {[-0.95, 0, 0.95].map((y, i) => (
        <mesh key={i} position={[0, y, 0]}>
          <boxGeometry args={[0.4, 0.06, 2.75]} />
          <meshStandardMaterial color="#36465f" metalness={0.6} />
        </mesh>
      ))}
    </group>
  )
}

// ── 코일 (냉각=찬물 파랑 / 가열=뜨거운 빨강, 개도에 비례 발광) ────────────
// mode: 'cool' | 'heat'  ·  active: 0~1 (밸브 개도)
// 동작(개도↑)할수록 해당 온도색이 진하고 밝게, 정지하면 어두운 회색
const COIL_COLORS = {
  cool: { dim: '#27384f', on: '#22d3ee', glow: '#38bdf8' }, // 찬물: 청록/하늘색
  heat: { dim: '#3a2a24', on: '#ff4d2e', glow: '#ff7a3c' }, // 가열: 적색/주황
}
function Coil({ position, mode, active, alarm }) {
  const bodyRef = useRef()
  const a = clamp01(active)
  const C = COIL_COLORS[mode] ?? COIL_COLORS.cool
  // 개도에 따라 dim → on 색 보간 (동작할수록 온도색이 선명)
  const color = useMemo(
    () => new THREE.Color(C.dim).lerp(new THREE.Color(C.on), 0.25 + a * 0.75),
    [a, C.dim, C.on]
  )
  useFrame((state) => {
    if (!bodyRef.current) return
    const t = state.clock.elapsedTime
    const pulse = alarm ? 0.5 + 0.5 * Math.sin(t * 6) : 1
    bodyRef.current.emissiveIntensity = (alarm ? 1.6 : 0.15 + a * 1.4) * pulse
  })
  const fins = [-1.0, -0.6, -0.2, 0.2, 0.6, 1.0]
  return (
    <group position={position}>
      {/* 코일 본체 */}
      <mesh>
        <boxGeometry args={[0.5, 2.9, 2.7]} />
        <meshStandardMaterial
          ref={bodyRef}
          color="#16223a"
          emissive={alarm ? '#ef4444' : color}
          transparent
          opacity={0.6}
        />
      </mesh>
      {/* 냉매/온수 배관 (수평 튜브) — 동작 시 온도색으로 발광 */}
      {fins.map((y, i) => (
        <mesh key={i} position={[0, y, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.08, 0.08, 2.6, 10]} />
          <meshStandardMaterial
            color={color}
            emissive={a > 0.05 ? C.glow : '#1a2333'}
            emissiveIntensity={0.2 + a * 1.2}
            metalness={0.4}
          />
        </mesh>
      ))}
    </group>
  )
}

// ── 급기팬 (RPM에 비례 회전, 정지 시 멈춤) ───────────────────────────────
function Fan({ position, speed, running, alarm }) {
  const ref = useRef()
  const ringRef = useRef()
  useFrame((state, delta) => {
    if (ref.current && running) {
      ref.current.rotation.x += delta * (speed / 1450) * 14
    }
    if (ringRef.current) {
      const t = state.clock.elapsedTime
      ringRef.current.emissiveIntensity = alarm ? 0.6 + 0.4 * Math.sin(t * 6) : 0.1
    }
  })
  const blades = [0, 1, 2, 3, 4, 5]
  return (
    <group position={position}>
      {/* 팬 하우징 링 */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[1.25, 0.12, 12, 32]} />
        <meshStandardMaterial
          ref={ringRef}
          color="#46597a"
          emissive={alarm ? '#ef4444' : '#1a2740'}
          metalness={0.7}
        />
      </mesh>
      {/* 회전 블레이드 */}
      <group ref={ref}>
        <mesh>
          <cylinderGeometry args={[0.28, 0.28, 0.4, 16]} />
          <meshStandardMaterial color="#64789c" metalness={0.8} roughness={0.3} />
        </mesh>
        {blades.map((b) => (
          <mesh key={b} rotation={[(b / blades.length) * Math.PI * 2, 0, 0.5]}>
            <boxGeometry args={[0.06, 2.0, 0.45]} />
            <meshStandardMaterial color="#8fa6c9" metalness={0.6} roughness={0.4} side={THREE.DoubleSide} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

// ── 공기 흐름 파티클 (풍량∝속도/수, 습도↑→흰 미스트) ─────────────────────
function Airflow({ airflow, humidity }) {
  const COUNT = 90
  const ref = useRef()
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const seeds = useMemo(
    () =>
      Array.from({ length: COUNT }, () => ({
        x: Math.random() * 13 - 6.5,
        y: (Math.random() - 0.5) * 2.4,
        z: (Math.random() - 0.5) * 2.2,
        s: 0.035 + Math.random() * 0.05,
      })),
    []
  )
  useFrame((_, delta) => {
    if (!ref.current) return
    const speed = (airflow / 12000) * 7 // 풍량 0 → 정지
    seeds.forEach((p, i) => {
      p.x += delta * speed
      if (p.x > 6.5) {
        p.x = -6.5
        p.y = (Math.random() - 0.5) * 2.4
        p.z = (Math.random() - 0.5) * 2.2
      }
      dummy.position.set(p.x, p.y, p.z)
      dummy.scale.setScalar(p.s)
      dummy.updateMatrix()
      ref.current.setMatrixAt(i, dummy.matrix)
    })
    ref.current.instanceMatrix.needsUpdate = true
  })
  const mist = humidity > 60
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, COUNT]}>
      <sphereGeometry args={[1, 8, 8]} />
      <meshBasicMaterial
        color={mist ? '#e3f1ff' : '#7fc4ff'}
        transparent
        opacity={mist ? 0.6 : 0.42}
      />
    </instancedMesh>
  )
}

// ── 부위 라벨 ────────────────────────────────────────────────────────────
function Tag({ position, title, value, sub, alarm, big }) {
  return (
    <Html position={position} center distanceFactor={big ? 9 : 14} zIndexRange={[10, 0]}>
      <div className={`ahu3d-tag ${big ? 'ahu3d-tag--big' : ''} ${alarm ? 'ahu3d-tag--alarm' : ''}`}>
        <span className="ahu3d-tag__t">{title}</span>
        {value != null && <span className="ahu3d-tag__v">{value}</span>}
        {sub != null && <span className="ahu3d-tag__s">{sub}</span>}
      </div>
    </Html>
  )
}

// ── 케이싱 (반투명 단면 박스) ────────────────────────────────────────────
function Casing() {
  return (
    <mesh position={[0, 0, -0.1]}>
      <boxGeometry args={[13, 3.4, 3.2]} />
      <meshStandardMaterial color="#16233d" transparent opacity={0.07} side={THREE.DoubleSide} />
      <Edges color="#33507d" />
    </mesh>
  )
}

// ── 덕트 한 구간 (반투명 사각 덕트) ──────────────────────────────────────
function DuctSegment({ a, b, size }) {
  const mid = a.clone().add(b).multiplyScalar(0.5)
  const dir = b.clone().sub(a)
  const len = dir.length()
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.clone().normalize()
  )
  return (
    <mesh position={mid} quaternion={quat}>
      <boxGeometry args={[size, len + size * 0.5, size]} />
      <meshStandardMaterial color="#34507a" transparent opacity={0.16} side={THREE.DoubleSide} />
      <Edges color="#46638c" />
    </mesh>
  )
}

// 폴리라인 경로 위의 거리 d 지점 좌표
function pointAt(segs, segLens, d) {
  let rem = d
  for (let i = 0; i < segs.length; i++) {
    if (rem <= segLens[i]) return segs[i].a.clone().lerp(segs[i].b, rem / segLens[i])
    rem -= segLens[i]
  }
  return segs[segs.length - 1].b.clone()
}

// ── 덕트 + 공기 흐름 파티클 (덕트 단면을 채우며 경로 따라 흐름) ───────────
// flow(0~1): 공기량 → 보이는 파티클 수·속도에 반영
function DuctPath({ points, color, count = 26, size = 0.6, speed = 2.2, flow = 1, dotSize = 0.12 }) {
  const segs = useMemo(
    () =>
      points.slice(1).map((p, i) => ({
        a: new THREE.Vector3(...points[i]),
        b: new THREE.Vector3(...p),
      })),
    [points]
  )
  const segLens = useMemo(() => segs.map((s) => s.a.distanceTo(s.b)), [segs])
  const total = useMemo(() => segLens.reduce((x, y) => x + y, 0), [segLens])
  const ref = useRef()
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const offsets = useRef(Array.from({ length: count }, (_, i) => (i / count) * total))
  // 파티클마다 덕트 단면 내 고정 오프셋 → 중심선이 아닌 "덕트 내부"를 채우며 흐름
  const jitter = useMemo(() => {
    const r = size * 0.32
    return Array.from({ length: count }, () => [
      (Math.random() * 2 - 1) * r,
      (Math.random() * 2 - 1) * r,
      (Math.random() * 2 - 1) * r,
    ])
  }, [count, size])

  useFrame((_, delta) => {
    if (!ref.current) return
    const f = clamp01(flow)
    const visible = Math.round(count * f)              // 공기량 → 보이는 파티클 수
    const sp = speed * (0.15 + 0.85 * f)               // 공기량 → 속도
    offsets.current = offsets.current.map((d) => (d + delta * sp) % total)
    offsets.current.forEach((d, i) => {
      if (i >= visible) { dummy.scale.setScalar(0); dummy.updateMatrix(); ref.current.setMatrixAt(i, dummy.matrix); return }
      const pos = pointAt(segs, segLens, d)
      dummy.position.set(pos.x + jitter[i][0], pos.y + jitter[i][1], pos.z + jitter[i][2])
      dummy.scale.setScalar(dotSize)
      dummy.updateMatrix()
      ref.current.setMatrixAt(i, dummy.matrix)
    })
    ref.current.instanceMatrix.needsUpdate = true
  })

  return (
    <group>
      {segs.map((s, i) => (
        <DuctSegment key={i} a={s.a} b={s.b} size={size} />
      ))}
      <instancedMesh ref={ref} args={[undefined, undefined, count]}>
        <sphereGeometry args={[1, 6, 6]} />
        <meshBasicMaterial color={color} transparent opacity={0.95} />
      </instancedMesh>
    </group>
  )
}

// ── 사무실 (급기로 온도 조절되는 공간) ───────────────────────────────────
function Office({ center, roomTemp, roomSP, supplyTemp, airflow, alarm }) {
  const W = 6, H = 4.4, D = 5
  const tint = useMemo(() => tempColor(roomTemp), [roomTemp])
  const supplyTint = useMemo(() => tempColor(supplyTemp), [supplyTemp])

  // 천장 디퓨저에서 내려오는 급기 파티클
  const COUNT = 40
  const ref = useRef()
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const seeds = useMemo(
    () =>
      Array.from({ length: COUNT }, () => ({
        x: (Math.random() - 0.5) * (W - 1.5),
        y: Math.random() * H,
        z: (Math.random() - 0.5) * (D - 1.5),
        s: 0.05 + Math.random() * 0.05,
      })),
    []
  )
  const tintRef = useRef()
  useFrame((state) => {
    if (ref.current) {
      const fall = (airflow / 12000) * 1.6
      seeds.forEach((p, i) => {
        p.y -= 0.016 * (0.4 + fall)
        if (p.y < 0.2) {
          p.y = H - 0.4
          p.x = (Math.random() - 0.5) * (W - 1.5)
          p.z = (Math.random() - 0.5) * (D - 1.5)
        }
        dummy.position.set(p.x, -H / 2 + p.y, p.z)
        dummy.scale.setScalar(p.s)
        dummy.updateMatrix()
        ref.current.setMatrixAt(i, dummy.matrix)
      })
      ref.current.instanceMatrix.needsUpdate = true
    }
    if (tintRef.current && alarm) {
      const t = state.clock.elapsedTime
      tintRef.current.opacity = 0.12 + 0.1 * Math.sin(t * 6)
    }
  })

  return (
    <group position={center}>
      {/* 유리 벽 (반투명) */}
      <mesh>
        <boxGeometry args={[W, H, D]} />
        <meshStandardMaterial color="#0f1b30" transparent opacity={0.05} side={THREE.DoubleSide} />
        <Edges color={alarm ? '#ef4444' : '#3a557f'} />
      </mesh>
      {/* 실내 공기 온도 틴트 */}
      <mesh>
        <boxGeometry args={[W - 0.2, H - 0.2, D - 0.2]} />
        <meshBasicMaterial ref={tintRef} color={tint} transparent opacity={0.12} depthWrite={false} />
      </mesh>
      {/* 바닥 */}
      <mesh position={[0, -H / 2 + 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color="#16223a" />
      </mesh>
      {/* 책상 */}
      <group position={[0.6, -H / 2 + 0.45, 0.4]}>
        <mesh position={[0, 0.42, 0]}>
          <boxGeometry args={[1.6, 0.08, 0.9]} />
          <meshStandardMaterial color="#3a4a66" />
        </mesh>
        {[[-0.7, -0.35], [0.7, -0.35], [-0.7, 0.35], [0.7, 0.35]].map(([dx, dz], i) => (
          <mesh key={i} position={[dx, 0.0, dz]}>
            <boxGeometry args={[0.08, 0.85, 0.08]} />
            <meshStandardMaterial color="#26344c" />
          </mesh>
        ))}
        {/* 모니터 */}
        <mesh position={[0, 0.75, -0.3]}>
          <boxGeometry args={[0.7, 0.42, 0.05]} />
          <meshStandardMaterial color="#0b1322" emissive="#1e3a5f" emissiveIntensity={0.5} />
        </mesh>
      </group>
      {/* 천장 디퓨저 (급기구) */}
      <mesh position={[0, H / 2 - 0.05, 0]}>
        <boxGeometry args={[1.4, 0.12, 1.4]} />
        <meshStandardMaterial color="#4a627f" emissive={supplyTint} emissiveIntensity={0.4} metalness={0.5} />
      </mesh>
      {/* 급기 파티클 (디퓨저에서 하강) */}
      <instancedMesh ref={ref} args={[undefined, undefined, COUNT]}>
        <sphereGeometry args={[1, 6, 6]} />
        <meshBasicMaterial color={supplyTint} transparent opacity={0.55} />
      </instancedMesh>
    </group>
  )
}

const ROOM_CENTER = [5.2, 0, 0]
const AHU_INLET_X = -9.9        // 환기덕트가 내려와 믹싱되는 지점(월드 x)

// 덕트 경로 (월드 좌표) — 급기/환기를 y축으로 위·아래 분리(겹침 방지)
const SA_Y = 2.5  // 급기덕트 높이
const RA_Y = 3.7  // 환기덕트 높이 (급기 위, 충분히 떨어짐)
// 급기(SA): AHU 우측 출구 → 상부(y2.5) → 사무실 천장 디퓨저
const SUPPLY_DUCT = [[-1.6, 1.0, 0], [-1.6, SA_Y, 0], [5.2, SA_Y, 0], [5.2, 2.3, 0]]
// 환기(RA) 메인: 사무실 끝(우측, x7.6)에서 픽업 → 급기덕트 위(y3.7) → 분기점(junction)
const RETURN_DUCT = [[7.6, 2.1, 0], [7.6, RA_Y, 0], [AHU_INLET_X, RA_Y, 0]]
// 재순환(RECIRC): 분기점 → 공조기 안으로 하강 (환기댐퍼가 닫힌 비율만큼)
const RECIRC_DUCT = [[AHU_INLET_X, RA_Y, 0], [AHU_INLET_X, 1.2, 0]]
// 배기(EA): 분기점 → 위로 → 왼쪽으로 꺾여 외부 배출 (환기댐퍼가 열린 비율만큼)
const EXHAUST_DUCT = [[AHU_INLET_X, RA_Y, 0], [AHU_INLET_X, 5.2, 0], [AHU_INLET_X - 2.6, 5.2, 0]]
const EXHAUST_COLOR = '#94a3b8' // 배기(외부로 버려지는 공기) 색
// 외기(OA): 공조기 좌측면 → 왼쪽 수평으로 → 외기 루버 (수평 흡입)
const OUTDOOR_DUCT = [[-13.9, 0.0, 0], [-10.55, 0.0, 0]]

// ── 씬 ───────────────────────────────────────────────────────────────────
function Scene({ eq }) {
  const v = (k) => eq?.points?.[k]?.value ?? 0
  const alarmKeys = useMemo(
    () => new Set((eq?.alarms ?? []).map((a) => ALARM_PART[a.key]).filter(Boolean)),
    [eq?.alarms]
  )
  const running = eq?.runStatus !== false

  const fanSpeed = v('fanSpeed')
  const coolValve = v('coolValve') / 100
  const heatValve = v('heatValve') / 100
  const filterDP = v('filterDP')
  const airflow = v('airflow')
  const humidity = v('supplyHumidity')
  const supplyTemp = v('supplyTemp')
  const roomTemp = v('roomTemp')
  const roomSP = eq?.roomSP ?? roomTemp
  const oaDamper = eq?.oaDamper ?? 0.3
  const raDamper = eq?.raDamper ?? 0.7
  const eaDamper = eq?.eaDamper ?? 1.0
  const outdoorTemp = eq?.outdoorTemp ?? v('outdoorTemp')
  const mixedTemp = eq?.mixedTemp ?? v('mixedTemp')
  // 환기 분배: 환기댐퍼 개도 = 외부 배기 비율(배기댐퍼로 추가 게이팅), 나머지는 재순환
  const exhaustFrac = clamp01(raDamper * eaDamper)
  const recircFrac = 1 - exhaustFrac
  const af = airflow / 12000

  // 필터 막힘률: 80Pa(깨끗) → 220Pa(막힘)
  const clog = clamp01((filterDP - 80) / 140)

  const supplyTint = useMemo(() => tempColor(supplyTemp), [supplyTemp])
  const returnTint = useMemo(() => tempColor(roomTemp), [roomTemp])
  const outdoorTint = useMemo(() => tempColor(outdoorTemp), [outdoorTemp])

  return (
    <>
      <ambientLight intensity={0.6} />
      <directionalLight position={[8, 12, 10]} intensity={1.1} />
      <pointLight position={[-8, 5, 6]} intensity={0.5} color="#5b8bff" />
      <pointLight position={[6, 4, 6]} intensity={0.4} color="#7fffd4" />

      <Grid
        position={[0, -2.3, 0]}
        args={[40, 24]}
        cellColor="#1b2c47"
        sectionColor="#27406a"
        fadeDistance={44}
        infiniteGrid
      />

      {/* ── 공조기 (좌측, 축소 배치) ── */}
      <group position={[-6, 0, 0]} scale={0.7}>
        <Casing />
        <Airflow airflow={airflow} humidity={humidity} />
        {/* 믹스댐퍼: 외기+환기가 만나는 혼합 지점 (개도에 맞춰 표시) */}
        <Damper position={[-5.3, 0, 0]} open={0.6} color="#a3b4d4" />
        <Filter position={[-3.6, 0, 0]} clog={clog} alarm={alarmKeys.has('filter')} />
        <Coil position={[-1.6, 0, 0]} mode="cool" active={coolValve} alarm={alarmKeys.has('coolCoil')} />
        <Coil position={[0.2, 0, 0]} mode="heat" active={heatValve} alarm={alarmKeys.has('heatCoil')} />
        <Fan position={[3.2, 0, 0]} speed={fanSpeed} running={running} alarm={alarmKeys.has('fan')} />

        <Tag position={[-5.3, 1.6, 0]} title="믹스댐퍼" />
        <Tag position={[-3.6, 2.4, 0]} title="필터" value={`${Math.round(filterDP)}Pa`} alarm={alarmKeys.has('filter')} />
        <Tag position={[-1.6, 2.4, 0]} title="냉각코일" value={`${Math.round(v('coolValve'))}%`} alarm={alarmKeys.has('coolCoil')} />
        <Tag position={[0.2, 2.4, 0]} title="가열코일" value={`${Math.round(v('heatValve'))}%`} alarm={alarmKeys.has('heatCoil')} />
        <Tag position={[3.2, 2.4, 0]} title="급기팬" value={`${Math.round(fanSpeed)} RPM`} alarm={alarmKeys.has('fan')} />
      </group>

      {/* ── 덕트 / 댐퍼 / 믹싱 (에어 흐름) ── */}
      {/* 급기(SA): AHU → 사무실 */}
      <DuctPath points={SUPPLY_DUCT} color={supplyTint} speed={2.6 * af + 0.2} />
      {/* 환기(RA) 메인: 사무실 → 분기점 (항상 전량) */}
      <DuctPath points={RETURN_DUCT} color={returnTint} size={0.8} speed={2.2 * af + 0.2} flow={1} />
      {/* 재순환: 분기점 → 공조기 (환기댐퍼 닫힌 비율 = recircFrac) — 따뜻한 환기색 */}
      <DuctPath points={RECIRC_DUCT} color={returnTint} size={0.85} count={20} dotSize={0.16} speed={2.2 * af + 0.2} flow={recircFrac} />
      {/* 배기: 분기점 → 외부 (환기댐퍼 열린 비율 = exhaustFrac) — 회색(버려지는 공기) */}
      <DuctPath points={EXHAUST_DUCT} color={EXHAUST_COLOR} size={0.85} count={20} dotSize={0.16} speed={2.6 * af + 0.2} flow={exhaustFrac} />
      {/* 외기(OA): 좌측 수평 외기덕트 (외기온도 색, 외기댐퍼 개도에 비례) */}
      <DuctPath points={OUTDOOR_DUCT} color={outdoorTint} size={1.0} speed={2.0 * af + 0.1} flow={oaDamper} />

      {/* 외기댐퍼: 외기덕트 안 (수평류) */}
      <Damper position={[-11.4, 0, 0]} open={oaDamper} scale={0.5} color="#7fd4c0" />
      {/* 환기댐퍼: 분기점 배기측 (수직류) — 개도 = 외부 배기 비율 */}
      <Damper position={[AHU_INLET_X, 4.3, 0]} open={raDamper} scale={0.45} rotation={[0, 0, Math.PI / 2]} color="#d4b07f" />
      {/* 배기댐퍼(릴리프): 배기 수평 배출부 (수평류) */}
      <Damper position={[AHU_INLET_X - 1.6, 5.2, 0]} open={eaDamper} scale={0.42} color="#d48f8f" />

      {/* 외기 루버 (수평 흡입구, 좌측 끝) */}
      <mesh position={[-14.0, 0, 0]}>
        <boxGeometry args={[0.3, 1.5, 1.5]} />
        <meshStandardMaterial color="#3a557f" metalness={0.6} roughness={0.5} />
        <Edges color="#5eead4" />
      </mesh>
      {/* 배기 루버 (외부 배출구, 좌측 상단) */}
      <mesh position={[AHU_INLET_X - 2.7, 5.2, 0]}>
        <boxGeometry args={[0.3, 1.0, 1.0]} />
        <meshStandardMaterial color="#3a4658" metalness={0.6} roughness={0.5} />
        <Edges color="#94a3b8" />
      </mesh>
      {/* 외기 온도센서 (외기덕트에 설치) */}
      <mesh position={[-12.6, 0.55, 0.55]}>
        <cylinderGeometry args={[0.08, 0.08, 0.9, 8]} />
        <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.4} />
      </mesh>

      <Tag position={[2.6, 2.9, 0]} title="급기덕트" value={`${supplyTemp.toFixed(1)}°C`} />
      <Tag position={[2.0, RA_Y + 0.4, 0]} title="환기덕트" value={`${v('returnTemp').toFixed(1)}°C`} />
      <Tag position={[AHU_INLET_X - 3.4, 5.2, 0]} title="외부 배기" value={`${Math.round(exhaustFrac * 100)}%`} alarm={false} />
      <Tag position={[AHU_INLET_X + 1.1, 4.3, 0]} title="환기댐퍼" value={`${Math.round(raDamper * 100)}%`} />
      <Tag position={[AHU_INLET_X - 1.6, 5.9, 0]} title="배기댐퍼" value={`${Math.round(eaDamper * 100)}%`} />
      <Tag position={[AHU_INLET_X + 1.6, 1.5, 0]} title="재순환→공조기" value={`${Math.round(recircFrac * 100)}%`} />
      <Tag position={[-11.4, 1.0, 0]} title="외기댐퍼" value={`${Math.round(oaDamper * 100)}%`} />
      <Tag position={[-12.6, 1.5, 0.55]} title="외기온도" value={`${outdoorTemp.toFixed(1)}°C`} />
      <Tag position={[-9.5, -1.4, 0]} title="혼합공기" value={`${mixedTemp.toFixed(1)}°C`} />

      {/* ── 사무실 ── */}
      <Office
        center={ROOM_CENTER}
        roomTemp={roomTemp}
        roomSP={roomSP}
        supplyTemp={supplyTemp}
        airflow={airflow}
        alarm={alarmKeys.has('room')}
      />
      <Tag
        position={[5.2, 0.6, 2.7]}
        title="사무실 실내온도"
        value={`${roomTemp.toFixed(1)}°C`}
        sub={`목표 ${Number(roomSP).toFixed(1)}°C`}
        alarm={alarmKeys.has('room')}
        big
      />

      <OrbitControls
        target={[-3, 0.8, 0]}
        enablePan
        minDistance={8}
        maxDistance={60}
        maxPolarAngle={Math.PI / 2}
        enableDamping
      />
    </>
  )
}

export default function AHU3D({ eq }) {
  return (
    <div className="ahu3d">
      <div className="ahu3d__head">
        <span className="ahu3d__title">설비 3D 뷰 — {eq?.name ?? ''}</span>
        <span className="ahu3d__hint">드래그: 회전 · 휠: 줌</span>
      </div>
      <div className="ahu3d__canvas">
        <Canvas camera={{ position: [-2, 9, 25], fov: 36 }} dpr={[1, 2]}>
          <color attach="background" args={['#080d18']} />
          <Scene eq={eq} />
        </Canvas>
      </div>
    </div>
  )
}
