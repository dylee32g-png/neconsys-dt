const TRACKS = [
  { key: 'supplyTemp',     label: '급기온도',  unit: '°C',  color: '#60a5fa', alarmHigh: 20,  alarmLow: 15  },
  { key: 'supplyHumidity', label: '급기습도',  unit: '%RH', color: '#2dd4bf', alarmHigh: 62,  alarmLow: 38  },
  { key: 'filterDP',       label: '필터차압',  unit: 'Pa',  color: '#fbbf24', alarmHigh: 150                },
  { key: 'fanSpeed',       label: '팬속도',    unit: 'RPM', color: '#a78bfa', alarmLow: 500                 },
]

function Sparkline({ data, track }) {
  const W = 600, H = 64
  const PL = 2, PR = 2, PT = 6, PB = 6

  const vals = data.map(d => d[track.key]?.value).filter(v => v != null)
  if (vals.length < 2) return <div style={{ height: H }} />

  const lo = track.alarmLow  != null ? track.alarmLow  * 0.92 : Math.min(...vals) * 0.97
  const hi = track.alarmHigh != null ? track.alarmHigh * 1.08 : Math.max(...vals) * 1.03
  const rng = hi - lo || 1

  const xf = i => PL + (i / (vals.length - 1)) * (W - PL - PR)
  const yf = v => PT + (1 - (v - lo) / rng) * (H - PT - PB)

  const path = vals.map((v, i) => `${i === 0 ? 'M' : 'L'}${xf(i).toFixed(1)},${yf(v).toFixed(1)}`).join(' ')
  const cur  = vals[vals.length - 1]
  const isAl = (track.alarmHigh != null && cur > track.alarmHigh) ||
               (track.alarmLow  != null && cur < track.alarmLow)

  return (
    <div className="sparkline">
      <div className="sparkline__head">
        <span className="sparkline__label">{track.label}</span>
        <span className={`sparkline__cur ${isAl ? 'sparkline__cur--alarm' : ''}`}>
          {cur.toFixed(1)}<em>{track.unit}</em>
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none">
        {/* 알람 상한선 */}
        {track.alarmHigh != null && (() => { const ay = yf(track.alarmHigh); return ay > PT && ay < H - PB ? (
          <line x1={PL} y1={ay} x2={W - PR} y2={ay} stroke="rgba(239,68,68,0.45)" strokeWidth="1" strokeDasharray="5,4" />
        ) : null })()}
        {/* 알람 하한선 */}
        {track.alarmLow  != null && (() => { const ay = yf(track.alarmLow);  return ay > PT && ay < H - PB ? (
          <line x1={PL} y1={ay} x2={W - PR} y2={ay} stroke="rgba(239,68,68,0.45)" strokeWidth="1" strokeDasharray="5,4" />
        ) : null })()}
        {/* 데이터 라인 */}
        <path d={path} fill="none" stroke={track.color} strokeWidth="1.8" strokeLinejoin="round" />
        {/* 현재값 점 */}
        <circle cx={xf(vals.length - 1)} cy={yf(cur)} r="3.5" fill={track.color} />
      </svg>
    </div>
  )
}

export default function TrendChart({ data }) {
  return (
    <div className="trend-chart">
      <div className="trend-chart__title">트렌드 (최근 60초)</div>
      <div className="trend-chart__body">
        {TRACKS.map(t => (
          <Sparkline key={t.key} data={data} track={t} />
        ))}
      </div>
    </div>
  )
}
