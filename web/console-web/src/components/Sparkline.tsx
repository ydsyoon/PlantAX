interface SparklineProps {
  points: Array<[number, number]>
  width?: number
  height?: number
  color?: string
  label: string
}

export function Sparkline({ points, width = 120, height = 32, color = 'var(--series-1)', label }: SparklineProps) {
  if (points.length < 2) {
    return <svg width={width} height={height} role="img" aria-label={label} />
  }
  const values = points.map(([, value]) => value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const first = points[0][0]
  const last = points[points.length - 1][0]
  const timeSpan = last - first || 1
  const path = points
    .map(([ts, value], index) => {
      const x = ((ts - first) / timeSpan) * (width - 2) + 1
      const y = height - 2 - ((value - min) / span) * (height - 4)
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}
