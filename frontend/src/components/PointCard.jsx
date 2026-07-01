export default function PointCard({ point, isAlarm }) {
  const cls = isAlarm ? 'point-card point-card--alarm' : 'point-card'
  return (
    <div className={cls}>
      <div className="point-card__label">{point.label}</div>
      <div className="point-card__value">
        {typeof point.value === 'number' && !Number.isInteger(point.value)
          ? point.value.toFixed(1)
          : point.value}
        <span className="point-card__unit">{point.unit}</span>
      </div>
      {point.sp != null && (
        <div className="point-card__sp">SP {point.sp}{point.unit}</div>
      )}
    </div>
  )
}
