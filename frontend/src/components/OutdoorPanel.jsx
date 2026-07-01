import { useState, useEffect, useRef } from 'react'

// 슬라이더 한 줄 (로컬 편집 → 놓을 때 커밋)
function Slider({ label, value, min, max, step, unit, fmt, onCommit, accent }) {
  const [local, setLocal] = useState(value)
  const editing = useRef(false)
  useEffect(() => { if (!editing.current) setLocal(value) }, [value])

  const display = fmt ? fmt(local) : `${local}${unit ?? ''}`
  return (
    <div className="od-row">
      <div className="od-row__head">
        <span className="od-row__label">{label}</span>
        <span className="od-row__val" style={accent ? { color: accent } : undefined}>{display}</span>
      </div>
      <input
        className="od-slider"
        type="range"
        min={min}
        max={max}
        step={step}
        value={local}
        onChange={(e) => { editing.current = true; setLocal(Number(e.target.value)) }}
        onMouseUp={(e) => { editing.current = false; onCommit(Number(e.target.value)) }}
        onTouchEnd={(e) => { editing.current = false; onCommit(Number(e.target.value)) }}
      />
    </div>
  )
}

// 외기온도 + 외기/환기/배기 댐퍼 제어 패널
export default function OutdoorPanel({ outdoorTemp, mixedTemp, oaDamper, raDamper, eaDamper, onOutdoor, onDamper }) {
  // 환기 분배: 환기댐퍼 개도 = 외부 배기 비율, 나머지는 재순환 (배기댐퍼로 추가 게이팅)
  const exhaustPct = Math.round((raDamper ?? 0) * (eaDamper ?? 1) * 100)
  const recircPct = 100 - exhaustPct
  return (
    <div className="outdoor-panel">
      <div className="outdoor-panel__title">외기 · 댐퍼 제어</div>

      <div className="od-sensors">
        <div className="od-sensor">
          <span className="od-sensor__label">외기온도 센서</span>
          <span className="od-sensor__val">{outdoorTemp != null ? outdoorTemp.toFixed(1) : '--'}<em>°C</em></span>
        </div>
        <div className="od-sensor">
          <span className="od-sensor__label">혼합공기</span>
          <span className="od-sensor__val od-sensor__val--mix">{mixedTemp != null ? mixedTemp.toFixed(1) : '--'}<em>°C</em></span>
        </div>
      </div>

      <Slider
        label="외기온도 설정"
        value={outdoorTemp ?? 30}
        min={-15} max={45} step={1} unit="°C"
        onCommit={onOutdoor}
        accent="#5eead4"
      />
      <Slider
        label="외기댐퍼 (OA)"
        value={Math.round((oaDamper ?? 0) * 100)}
        min={0} max={100} step={5} unit="%"
        onCommit={(v) => onDamper({ oa: v / 100 })}
        accent="#7fd4c0"
      />
      <Slider
        label="환기댐퍼 (RA) · 배기비율"
        value={Math.round((raDamper ?? 0) * 100)}
        min={0} max={100} step={5} unit="%"
        onCommit={(v) => onDamper({ ra: v / 100 })}
        accent="#d4b07f"
      />
      <Slider
        label="배기댐퍼 (EA) · 릴리프"
        value={Math.round((eaDamper ?? 0) * 100)}
        min={0} max={100} step={5} unit="%"
        onCommit={(v) => onDamper({ ea: v / 100 })}
        accent="#d48f8f"
      />

      <div className="od-split">
        <span className="od-split__item od-split__item--ea">외부 배기 {exhaustPct}%</span>
        <span className="od-split__item od-split__item--ra">재순환 {recircPct}%</span>
      </div>
    </div>
  )
}
