import { useState, useEffect, useRef, useCallback } from 'react'
import PointCard from './components/PointCard'
import AHU3D from './components/AHU3D'
import TrendChart from './components/TrendChart'
import PIDChart from './components/PIDChart'
import AlarmPanel from './components/AlarmPanel'
import ScenarioPanel from './components/ScenarioPanel'
import SetpointPanel from './components/SetpointPanel'
import OutdoorPanel from './components/OutdoorPanel'

const WS_URL = 'ws://localhost:8080'
const MAX_TREND = 60

// 포인트 카드 → 관련 알람 키 매핑 (알람 시 카드 강조)
const POINT_ALARM = {
  roomTemp:       ['roomTempHigh', 'roomTempLow'],
  supplyTemp:     ['supplyTempHigh', 'supplyTempLow'],
  supplyHumidity: ['humidityHigh', 'humidityLow'],
  filterDP:       ['filterDPHigh'],
  fanSpeed:       ['fanFault'],
}

export default function App() {
  const [equipList, setEquipList] = useState([])
  const [selected, setSelected] = useState(0)        // 선택된 설비 인덱스
  const [connected, setConnected] = useState(false)
  const [trendMap, setTrendMap] = useState({})        // { equipId: [...points] }
  const wsRef = useRef(null)

  const connect = useCallback(() => {
    const ws = new WebSocket(WS_URL)

    ws.onopen = () => setConnected(true)

    ws.onmessage = e => {
      const msg = JSON.parse(e.data)
      if (msg.type === 'tick') {
        setEquipList(msg.equipment)
        setTrendMap(prev => {
          const next = { ...prev }
          msg.equipment.forEach(eq => {
            const prev2 = next[eq.id] ?? []
            next[eq.id] = [...prev2, { t: msg.timestamp, ...eq.points }].slice(-MAX_TREND)
          })
          return next
        })
      }
    }

    ws.onclose = () => {
      setConnected(false)
      setTimeout(connect, 3000)
    }

    ws.onerror = () => ws.close()
    wsRef.current = ws
  }, [])

  useEffect(() => {
    connect()
    return () => wsRef.current?.close()
  }, [connect])

  const sendScenario = (scenario) => {
    const eq = equipList[selected]
    if (!eq || wsRef.current?.readyState !== WebSocket.OPEN) return
    wsRef.current.send(JSON.stringify({ type: 'scenario', equipmentId: eq.id, scenario }))
  }

  const sendSetpoint = (value) => {
    const eq = equipList[selected]
    if (!eq || wsRef.current?.readyState !== WebSocket.OPEN) return
    wsRef.current.send(JSON.stringify({ type: 'setpoint', equipmentId: eq.id, value }))
  }

  const sendPID = (gains) => {
    const eq = equipList[selected]
    if (!eq || wsRef.current?.readyState !== WebSocket.OPEN) return
    wsRef.current.send(JSON.stringify({ type: 'pid', equipmentId: eq.id, gains }))
  }

  const sendOutdoor = (value) => {
    const eq = equipList[selected]
    if (!eq || wsRef.current?.readyState !== WebSocket.OPEN) return
    wsRef.current.send(JSON.stringify({ type: 'outdoor', equipmentId: eq.id, value }))
  }

  const sendDamper = (dampers) => {
    const eq = equipList[selected]
    if (!eq || wsRef.current?.readyState !== WebSocket.OPEN) return
    wsRef.current.send(JSON.stringify({ type: 'damper', equipmentId: eq.id, dampers }))
  }

  const eq    = equipList[selected]
  const trend = eq ? (trendMap[eq.id] ?? []) : []
  const alarmKeys = new Set((eq?.alarms ?? []).map(a => a.key))

  return (
    <div className="app">
      {/* ── 헤더 ── */}
      <header className="topbar">
        <div className="topbar__brand">
          <span className="topbar__logo">NECONSYS</span>
          <span className="topbar__sub">Digital Twin</span>
        </div>
        <div className={`topbar__conn ${connected ? 'topbar__conn--ok' : 'topbar__conn--err'}`}>
          <span className="conn-dot" />
          {connected ? '시뮬레이터 연결됨' : '연결 중...'}
        </div>
      </header>

      {equipList.length === 0 ? (
        <div className="loading">
          <div className="loading__spinner" />
          시뮬레이터 연결 대기 중...
        </div>
      ) : (
        <div className="workspace">
          {/* ── 설비 탭 ── */}
          <div className="equip-tabs">
            {equipList.map((e, i) => (
              <button
                key={e.id}
                className={`equip-tab ${i === selected ? 'equip-tab--active' : ''} ${e.alarms.length ? 'equip-tab--alarm' : ''}`}
                onClick={() => setSelected(i)}
              >
                <span className={`equip-tab__dot ${e.runStatus ? 'equip-tab__dot--run' : 'equip-tab__dot--stop'}`} />
                {e.name}
                {e.alarms.length > 0 && <span className="equip-tab__badge">{e.alarms.length}</span>}
              </button>
            ))}
          </div>

          {/* ── 3D 설비+사무실 뷰 (전체 폭) ── */}
          <AHU3D eq={eq} />

          {/* ── 메인 레이아웃 ── */}
          <div className="main-layout">
            <div className="main-layout__left">
              {/* PID 제어 그래프 (설정값 vs 현재값) */}
              <PIDChart data={trend} pid={eq.pid} pidError={eq.pidError} onPID={sendPID} />
              {/* 포인트 그리드 */}
              <div className="section-title" style={{ marginTop: 16 }}>실시간 모니터링</div>
              <div className="points-grid">
                {Object.entries(eq.points).map(([k, p]) => (
                  <PointCard
                    key={k}
                    point={p}
                    isAlarm={(POINT_ALARM[k] ?? []).some(a => alarmKeys.has(a))}
                  />
                ))}
              </div>
              {/* 트렌드 차트 */}
              <TrendChart data={trend} />
            </div>

            <div className="main-layout__right">
              <SetpointPanel
                roomTemp={eq.roomTemp}
                roomSP={eq.roomSP}
                onSetpoint={sendSetpoint}
              />
              <OutdoorPanel
                outdoorTemp={eq.outdoorTemp}
                mixedTemp={eq.mixedTemp}
                oaDamper={eq.oaDamper}
                raDamper={eq.raDamper}
                eaDamper={eq.eaDamper}
                onOutdoor={sendOutdoor}
                onDamper={sendDamper}
              />
              <AlarmPanel activeAlarms={eq.alarms} history={eq.alarmHistory} />
              <ScenarioPanel
                equipmentId={eq.id}
                current={eq.scenario}
                onScenario={sendScenario}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
