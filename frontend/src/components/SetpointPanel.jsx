import { useState, useEffect, useRef } from 'react'

const SP_MIN = 16
const SP_MAX = 30

// 실내 목표온도 설정 패널
// 슬라이더/버튼으로 목표온도를 바꾸면 시뮬레이터로 setpoint 명령 전송
export default function SetpointPanel({ roomTemp, roomSP, onSetpoint }) {
  // 로컬 입력값 (드래그 중 즉시 반응). 서버 roomSP가 바뀌면 동기화
  const [local, setLocal] = useState(roomSP)
  const editingRef = useRef(false)

  useEffect(() => {
    if (!editingRef.current) setLocal(roomSP)
  }, [roomSP])

  const commit = (v) => {
    const clamped = Math.min(SP_MAX, Math.max(SP_MIN, v))
    setLocal(clamped)
    onSetpoint(clamped)
  }

  const diff = (roomTemp ?? 0) - local
  const status =
    Math.abs(diff) <= 0.6 ? { txt: '도달', cls: 'ok' }
      : diff > 0 ? { txt: '냉방 중', cls: 'cool' }
      : { txt: '난방 중', cls: 'heat' }

  return (
    <div className="setpoint-panel">
      <div className="setpoint-panel__title">실내 온도 제어</div>

      <div className="setpoint-readout">
        <div className="setpoint-readout__cur">
          <span className="setpoint-readout__label">현재</span>
          <span className="setpoint-readout__val">
            {roomTemp != null ? roomTemp.toFixed(1) : '--'}<em>°C</em>
          </span>
        </div>
        <div className={`setpoint-status setpoint-status--${status.cls}`}>{status.txt}</div>
        <div className="setpoint-readout__sp">
          <span className="setpoint-readout__label">목표</span>
          <span className="setpoint-readout__val setpoint-readout__val--sp">
            {local.toFixed(1)}<em>°C</em>
          </span>
        </div>
      </div>

      <div className="setpoint-stepper">
        <button className="setpoint-btn" onClick={() => commit(Math.round((local - 0.5) * 2) / 2)}>−</button>
        <input
          className="setpoint-slider"
          type="range"
          min={SP_MIN}
          max={SP_MAX}
          step="0.5"
          value={local}
          onChange={(e) => { editingRef.current = true; setLocal(Number(e.target.value)) }}
          onMouseUp={(e) => { editingRef.current = false; commit(Number(e.target.value)) }}
          onTouchEnd={(e) => { editingRef.current = false; commit(Number(e.target.value)) }}
        />
        <button className="setpoint-btn" onClick={() => commit(Math.round((local + 0.5) * 2) / 2)}>+</button>
      </div>

      <div className="setpoint-scale">
        <span>{SP_MIN}°</span>
        <span>{SP_MAX}°</span>
      </div>
    </div>
  )
}
