import { useState, useEffect, useRef } from 'react'

// PID 게인 조절 정의
const GAINS = [
  { key: 'kp', label: 'Kp', step: 0.5,  hint: '비례' },
  { key: 'ki', label: 'Ki', step: 0.05, hint: '적분' },
  { key: 'kd', label: 'Kd', step: 0.1,  hint: '미분' },
]

// SVG 차트 영역 (viewBox 좌표)
const W = 720, H = 280
const ML = 44, MR = 56, MT = 16, MB = 26
const PW = W - ML - MR
const PH = H - MT - MB

// 시뮬레이터 기본 PID 게인 (서버 값이 도착하기 전 표시용)
const DEFAULT_PID = { kp: 3.5, ki: 0.25, kd: 0.8 }

const num = (x, d = 0) => { const n = parseFloat(x); return Number.isFinite(n) ? n : d }

function fmtClock(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export default function PIDChart({ data, pid, pidError, onPID }) {
  // ── PID 게인 로컬 편집 상태 ──
  const [gains, setGains] = useState(pid ?? DEFAULT_PID)
  const editing = useRef(false)
  useEffect(() => {
    if (!editing.current && pid) setGains(pid)
  }, [pid])

  const commit = (next) => {
    setGains(next)
    onPID({ kp: num(next.kp), ki: num(next.ki), kd: num(next.kd) })
  }
  const bump = (key, dir, step) => {
    const val = Math.max(0, Math.round((num(gains[key]) + dir * step) * 100) / 100)
    commit({ ...gains, [key]: val })
  }

  // ── 데이터 추출 ──
  const pts = (data ?? []).filter((d) => d.roomTemp).map((d) => ({
    t: d.t,
    pv: d.roomTemp.value,
    sp: d.roomTemp.sp,
  }))

  const hasData = pts.length >= 2

  // Y(온도) 범위
  let lo = 16, hi = 30
  if (hasData) {
    const all = pts.flatMap((p) => [p.pv, p.sp])
    lo = Math.floor(Math.min(...all) - 1)
    hi = Math.ceil(Math.max(...all) + 1)
    if (hi - lo < 6) { const m = (hi + lo) / 2; lo = Math.floor(m - 3); hi = Math.ceil(m + 3) }
  }
  const xf = (i) => ML + (pts.length > 1 ? (i / (pts.length - 1)) * PW : 0)
  const yf = (v) => MT + (1 - (v - lo) / (hi - lo)) * PH

  const pathOf = (sel) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xf(i).toFixed(1)},${yf(sel(p)).toFixed(1)}`).join(' ')

  // Y 눈금 (2°C 간격)
  const yTicks = []
  for (let t = lo; t <= hi; t += 2) yTicks.push(t)
  // X 눈금 (5개 시각)
  const xTickIdx = hasData
    ? [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (pts.length - 1)))
    : []

  const last = pts[pts.length - 1]

  return (
    <div className="pid-chart">
      <div className="pid-chart__head">
        <div className="pid-chart__title">실내온도 PID 제어 — 설정값 vs 현재값</div>
        <div className="pid-gains">
          {GAINS.map((g) => (
            <div className="pid-gain" key={g.key}>
              <span className="pid-gain__label">{g.label}<em>{g.hint}</em></span>
              <div className="pid-gain__ctrl">
                <button className="pid-gain__btn" onClick={() => bump(g.key, -1, g.step)}>−</button>
                <input
                  className="pid-gain__input"
                  type="number"
                  step={g.step}
                  value={gains[g.key]}
                  onFocus={() => { editing.current = true }}
                  onBlur={() => { editing.current = false }}
                  onChange={(e) => setGains({ ...gains, [g.key]: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Enter') commit({ ...gains, [g.key]: e.target.value }) }}
                />
                <button className="pid-gain__btn" onClick={() => bump(g.key, +1, g.step)}>+</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="pid-chart__legend">
        <span className="pid-legend pid-legend--sp">설정값 (SP)</span>
        <span className="pid-legend pid-legend--pv">현재값 (PV)</span>
        <span className="pid-legend pid-legend--err">
          오차 {pidError != null ? (pidError > 0 ? '+' : '') + pidError.toFixed(2) : '--'}°C
        </span>
      </div>

      <svg className="pid-chart__svg" viewBox={`0 0 ${W} ${H}`} width="100%" preserveAspectRatio="xMidYMid meet">
        {/* Y 그리드 + 라벨 */}
        {yTicks.map((t) => (
          <g key={`y${t}`}>
            <line x1={ML} y1={yf(t)} x2={ML + PW} y2={yf(t)} stroke="#1b2c47" strokeWidth="1" />
            <text x={ML - 8} y={yf(t) + 3} textAnchor="end" fontSize="10" fill="#4e6080">{t}°</text>
          </g>
        ))}
        {/* X 라벨 */}
        {xTickIdx.map((idx, k) => (
          <text key={`x${k}`} x={xf(idx)} y={H - 8} textAnchor="middle" fontSize="10" fill="#4e6080">
            {fmtClock(pts[idx]?.t)}
          </text>
        ))}
        {/* 축 */}
        <line x1={ML} y1={MT} x2={ML} y2={MT + PH} stroke="#2a3f63" strokeWidth="1" />
        <line x1={ML} y1={MT + PH} x2={ML + PW} y2={MT + PH} stroke="#2a3f63" strokeWidth="1" />

        {hasData ? (
          <>
            {/* 설정값 (파랑 점선) */}
            <path d={pathOf((p) => p.sp)} fill="none" stroke="#3b82f6" strokeWidth="2" strokeDasharray="6,4" />
            {/* 현재값 (주황 실선) */}
            <path d={pathOf((p) => p.pv)} fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeLinejoin="round" />
            {/* 끝점 + 값 라벨 */}
            <circle cx={xf(pts.length - 1)} cy={yf(last.sp)} r="3" fill="#3b82f6" />
            <circle cx={xf(pts.length - 1)} cy={yf(last.pv)} r="3.5" fill="#f59e0b" />
            <text x={ML + PW + 6} y={yf(last.sp) + 3} fontSize="11" fill="#3b82f6" fontWeight="700">{last.sp.toFixed(1)}</text>
            <text x={ML + PW + 6} y={yf(last.pv) + 3} fontSize="11" fill="#f59e0b" fontWeight="700">{last.pv.toFixed(1)}</text>
          </>
        ) : (
          <text x={W / 2} y={H / 2} textAnchor="middle" fontSize="12" fill="#4e6080">데이터 수집 중...</text>
        )}
      </svg>
    </div>
  )
}
