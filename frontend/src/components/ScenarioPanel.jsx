const SCENARIOS = [
  { id: 'normal',        label: '정상 운전',       color: 'green',  desc: '모든 값 정상 범위 복귀' },
  { id: 'filter_clog',   label: '필터 막힘',       color: 'amber',  desc: '필터 차압 서서히 상승 → 알람' },
  { id: 'cooling_fail',  label: '냉각 이상',       color: 'orange', desc: '급기온도 상승 → 알람' },
  { id: 'fan_fault',     label: '팬 이상',         color: 'red',    desc: '팬 속도 급감 → 정지' },
  { id: 'humidity_high', label: '습도 이상',       color: 'teal',   desc: '급기습도 상승 → 알람' },
]

export default function ScenarioPanel({ equipmentId, current, onScenario }) {
  return (
    <div className="scenario-panel">
      <div className="scenario-panel__title">시나리오 주입</div>
      <p className="scenario-panel__desc">장애 상황을 시뮬레이션합니다.</p>
      <div className="scenario-list">
        {SCENARIOS.map(s => (
          <button
            key={s.id}
            className={`scenario-btn scenario-btn--${s.color} ${current === s.id ? 'scenario-btn--active' : ''}`}
            onClick={() => onScenario(s.id)}
            title={s.desc}
          >
            <span className="scenario-btn__name">{s.label}</span>
            <span className="scenario-btn__desc">{s.desc}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
