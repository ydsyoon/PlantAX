import { useTranslation } from 'react-i18next'
import type { GasDetector, GasType } from '../../api/types'
import { formatNumber } from '../../lib/format'
import { useLive } from '../../live/liveContext'

const WORLD = { minX: -30, maxX: 40, minZ: -20, maxZ: 20 }
const VIEW = { width: 700, height: 400 }

const EQUIPMENT_FOOTPRINTS = [
  { id: 'P-101', x: 10, z: -2, w: 6, d: 4 },
  { id: 'P-101B', x: 10, z: 4, w: 6, d: 4 },
  { id: 'H-101', x: -12, z: -4, w: 12, d: 10 },
  { id: 'C-101', x: 24, z: 0, w: 7, d: 7, round: true },
]

function project(x: number, z: number) {
  const px = ((x - WORLD.minX) / (WORLD.maxX - WORLD.minX)) * VIEW.width
  const py = ((z - WORLD.minZ) / (WORLD.maxZ - WORLD.minZ)) * VIEW.height
  return { px, py }
}

function levelColor(level: string): string {
  if (level === 'SECOND') return 'var(--status-critical)'
  if (level === 'FIRST') return 'var(--status-warning)'
  return 'var(--status-good)'
}

const GASES: GasType[] = ['H2S', 'LEL', 'O2']

export function DetectorMap({ detectors }: { detectors: GasDetector[] }) {
  const { t } = useTranslation()
  const liveValues = useLive((state) => state.values)

  return (
    <svg viewBox={`0 0 ${VIEW.width} ${VIEW.height}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="group" aria-label={t('gasPpe.mapAria')}>
      <defs>
        <pattern id="map-grid" width={35} height={35} patternUnits="userSpaceOnUse">
          <path d="M35 0 H0 V35" fill="none" stroke="var(--grid)" strokeWidth={1} />
        </pattern>
      </defs>
      <rect width={VIEW.width} height={VIEW.height} fill="url(#map-grid)" rx={8} />
      {EQUIPMENT_FOOTPRINTS.map((item) => {
        const topLeft = project(item.x - item.w / 2, item.z - item.d / 2)
        const size = { w: (item.w / (WORLD.maxX - WORLD.minX)) * VIEW.width, h: (item.d / (WORLD.maxZ - WORLD.minZ)) * VIEW.height }
        return (
          <g key={item.id}>
            {item.round ? (
              <ellipse cx={topLeft.px + size.w / 2} cy={topLeft.py + size.h / 2} rx={size.w / 2} ry={size.h / 2} fill="var(--vessel)" stroke="var(--vessel-stroke)" />
            ) : (
              <rect x={topLeft.px} y={topLeft.py} width={size.w} height={size.h} rx={4} fill="var(--vessel)" stroke="var(--vessel-stroke)" />
            )}
            <text x={topLeft.px + size.w / 2} y={topLeft.py + size.h / 2 + 4} textAnchor="middle" fontSize={11} className="mono" fill="var(--text-secondary)">
              {item.id}
            </text>
          </g>
        )
      })}
      {detectors.map((detector) => {
        const { px, py } = project(detector.x, detector.z)
        const color = levelColor(detector.level)
        const readings = GASES.map((gas) => ({ gas, value: liveValues[`${detector.id}.${gas}`] ?? detector.readings?.[gas] }))
        const alarm = detector.level !== 'NORMAL'
        return (
          <g key={detector.id} transform={`translate(${px} ${py})`} role="img" aria-label={t('gasPpe.detectorAria', { id: detector.id, level: t(`gasLevel.${detector.level}`), location: detector.location })}>
            {alarm && <circle r={30} fill={color} opacity={0.18} className="blink" />}
            <circle r={11} fill={color} stroke="var(--surface-1)" strokeWidth={3} />
            <text y={4} textAnchor="middle" fontSize={10} fontWeight={700} fill="#0b0b0b" aria-hidden="true">
              {detector.level === 'SECOND' ? '2' : detector.level === 'FIRST' ? '1' : '✓'}
            </text>
            <g transform="translate(16 -26)">
              <rect width={118} height={58} rx={6} fill="var(--surface-1)" stroke={alarm ? color : 'var(--border-strong)'} strokeWidth={alarm ? 2 : 1} />
              <text x={8} y={15} fontSize={11} fontWeight={700} className="mono" fill="var(--text-primary)">
                {detector.id}
              </text>
              {readings.map((reading, index) => (
                <text key={reading.gas} x={8} y={29 + index * 12} fontSize={10} className="mono" fill="var(--text-secondary)">
                  {reading.gas.padEnd(4, ' ')} {formatNumber(reading.value, 1)} {reading.gas === 'H2S' ? 'ppm' : '%'}
                </text>
              ))}
            </g>
          </g>
        )
      })}
    </svg>
  )
}
