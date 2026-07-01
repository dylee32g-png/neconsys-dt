function fmtTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export default function AlarmPanel({ activeAlarms, history }) {
  return (
    <div className="alarm-panel">
      <div className="alarm-panel__title">알람 현황</div>

      <div className="alarm-panel__section-label">
        발생 중 <span className={`alarm-badge ${activeAlarms.length ? 'alarm-badge--active' : ''}`}>
          {activeAlarms.length}
        </span>
      </div>
      {activeAlarms.length === 0 ? (
        <div className="alarm-panel__ok">정상 운전 중</div>
      ) : (
        <ul className="alarm-list alarm-list--active">
          {activeAlarms.map(a => (
            <li key={a.key} className="alarm-item alarm-item--active">
              <span className="alarm-dot alarm-dot--red" />
              {a.msg}
            </li>
          ))}
        </ul>
      )}

      <div className="alarm-panel__section-label" style={{ marginTop: 16 }}>이력</div>
      {history.length === 0 ? (
        <div className="alarm-panel__ok">이력 없음</div>
      ) : (
        <ul className="alarm-list alarm-list--history">
          {history.map((h, i) => (
            <li key={i} className={`alarm-item alarm-item--history ${h.type === 'clear' ? 'alarm-item--clear' : ''}`}>
              <span className={`alarm-dot ${h.type === 'clear' ? 'alarm-dot--green' : 'alarm-dot--red'}`} />
              <span className="alarm-item__time">{fmtTime(h.time)}</span>
              <span>{h.msg}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
