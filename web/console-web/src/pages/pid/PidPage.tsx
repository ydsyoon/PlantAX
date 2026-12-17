import { useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { PageHeader, Panel } from '../../components/Panel'
import { formatNumber, formatSimClock, formatTime } from '../../lib/format'
import { findTagMeta, isOutOfRange } from '../../lib/tagCatalog'
import { useLive, useTagValue } from '../../live/liveContext'
import { TagTrendModal } from './TagTrendModal'

interface TagBoxProps {
  tag: string
  x: number
  y: number
  onOpen: (tag: string) => void
  digits?: number
}

const TAG_BOX_WIDTH = 132
const TAG_BOX_HEIGHT = 40

function TagBox({ tag, x, y, onOpen, digits = 1 }: TagBoxProps) {
  const { t } = useTranslation()
  const value = useTagValue(tag)
  const meta = findTagMeta(tag)
  const out = isOutOfRange(value, meta)
  const shortName = tag.split('.')[1] ?? tag
  const handleKey = (event: KeyboardEvent<SVGGElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onOpen(tag)
    }
  }
  return (
    <g
      className={`pid-tag${out ? ' out' : ''}`}
      transform={`translate(${x} ${y})`}
      role="button"
      tabIndex={0}
      aria-label={t('pid.tagAria', { tag, value: formatNumber(value, digits), unit: meta?.unit ?? '' })}
      data-tag={tag}
      onClick={() => onOpen(tag)}
      onKeyDown={handleKey}
    >
      <title>{`${tag} · ${meta?.description ?? ''}`}</title>
      <rect width={TAG_BOX_WIDTH} height={TAG_BOX_HEIGHT} rx={5} />
      <text className="tag-name" x={8} y={14}>
        {shortName}
      </text>
      <text className={`tag-value${out ? ' blink' : ''}`} x={8} y={32}>
        {formatNumber(value, digits)}
        <tspan fontSize={10} fontWeight={400} dx={4} style={{ fill: 'var(--text-secondary)' }}>
          {meta?.unit === '-' ? '' : meta?.unit}
        </tspan>
      </text>
    </g>
  )
}

function Pipe({ d, hot, flowing }: { d: string; hot?: boolean; flowing?: boolean }) {
  return (
    <path
      d={d}
      fill="none"
      stroke={hot ? 'var(--pipe-hot)' : 'var(--pipe)'}
      strokeWidth={4}
      strokeLinejoin="round"
      markerEnd="url(#arrow)"
      strokeDasharray={flowing ? undefined : '6 6'}
    />
  )
}

function ProductLabel({ x, y, label }: { x: number; y: number; label: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={84} height={30} rx={15} fill="var(--surface-3)" stroke="var(--border-strong)" />
      <text x={42} y={20} textAnchor="middle" fontSize={12} fontWeight={600}>
        {label}
      </text>
    </g>
  )
}

function EquipmentLabel({ x, y, id, name }: { x: number; y: number; id: string; name: string }) {
  return (
    <g>
      <text x={x} y={y} textAnchor="middle" fontSize={13} fontWeight={700} className="mono">
        {id}
      </text>
      <text x={x} y={y + 15} textAnchor="middle" fontSize={11} style={{ fill: 'var(--text-secondary)' }}>
        {name}
      </text>
    </g>
  )
}

function PidDiagram({ onOpen }: { onOpen: (tag: string) => void }) {
  const { t } = useTranslation()
  const pumpFlow = useTagValue('P-101.FLOW') ?? 1
  const pumpRunning = pumpFlow > 1
  const vib = useTagValue('P-101.VIB')
  const pumpAlarm = vib !== undefined && vib > 2.76

  return (
    <svg className="pid-svg" viewBox="0 0 1240 640" role="group" aria-label={t('pid.diagramAria')}>
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX={8} refY={5} markerWidth={5} markerHeight={5} orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--pipe)" />
        </marker>
        <linearGradient id="flame" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#f2a600" />
          <stop offset="1" stopColor="#e76624" stopOpacity={0.2} />
        </linearGradient>
      </defs>

      <rect x={30} y={330} width={100} height={130} rx={8} fill="var(--vessel)" stroke="var(--vessel-stroke)" strokeWidth={2} />
      <EquipmentLabel x={80} y={390} id="T-001" name={t('pid.crudeTank')} />

      <Pipe d="M130 430 H212" flowing={pumpRunning} />

      <g>
        <circle cx={245} cy={430} r={30} fill="var(--vessel)" stroke={pumpAlarm ? 'var(--status-critical)' : 'var(--vessel-stroke)'} strokeWidth={pumpAlarm ? 3 : 2} className={pumpAlarm ? 'blink' : undefined} />
        <path d="M232 415 L262 430 L232 445 Z" fill={pumpRunning ? 'var(--status-good)' : 'var(--text-muted)'} />
        <EquipmentLabel x={245} y={385} id="P-101" name={t('pid.feedPump')} />
      </g>

      <Pipe d="M275 430 H320 V470 H358" flowing={pumpRunning} />

      <g>
        <rect x={360} y={300} width={150} height={200} fill="var(--vessel)" stroke="var(--vessel-stroke)" strokeWidth={2} />
        <path d="M360 300 L405 240 H465 L510 300 Z" fill="var(--vessel)" stroke="var(--vessel-stroke)" strokeWidth={2} />
        <rect x={420} y={150} width={30} height={90} fill="var(--vessel)" stroke="var(--vessel-stroke)" strokeWidth={2} />
        <polyline points="360,470 490,470 490,445 380,445 380,420 490,420 490,395 380,395 380,370 490,370 490,345 380,345 380,330 510,330" fill="none" stroke="var(--pipe-hot)" strokeWidth={3} />
        {[390, 435, 480].map((cx) => (
          <path key={cx} d={`M${cx - 10} 500 Q${cx} 470 ${cx + 10} 500 Z`} fill="url(#flame)" />
        ))}
        <EquipmentLabel x={435} y={268} id="H-101" name={t('pid.heater')} />
      </g>

      <Pipe d="M510 330 H640 V420 H738" hot flowing={pumpRunning} />

      <g>
        <rect x={740} y={70} width={90} height={500} rx={44} fill="var(--vessel)" stroke="var(--vessel-stroke)" strokeWidth={2} />
        {Array.from({ length: 10 }, (_, index) => 120 + index * 42).map((y) => (
          <line key={y} x1={748} x2={822} y1={y} y2={y} stroke="var(--vessel-stroke)" strokeDasharray="4 4" strokeWidth={1} />
        ))}
        <EquipmentLabel x={785} y={330} id="C-101" name={t('pid.column')} />
      </g>

      <Pipe d="M785 70 V30 H1045 V58" />
      <circle cx={900} cy={30} r={16} fill="var(--vessel)" stroke="var(--vessel-stroke)" strokeWidth={2} />
      <path d="M890 22 L910 38 M890 38 L910 22" stroke="var(--vessel-stroke)" strokeWidth={1.5} />
      <text x={900} y={62} textAnchor="middle" fontSize={11} className="mono" style={{ fill: 'var(--text-secondary)' }}>
        E-101
      </text>
      <rect x={990} y={60} width={110} height={40} rx={20} fill="var(--vessel)" stroke="var(--vessel-stroke)" strokeWidth={2} />
      <text x={1045} y={85} textAnchor="middle" fontSize={11} className="mono">
        D-101
      </text>

      <Pipe d="M1100 80 H1146" />
      <ProductLabel x={1150} y={65} label={t('products.LPG')} />
      <Pipe d="M1010 100 V130 H834" />

      <Pipe d="M830 200 H1146" />
      <ProductLabel x={1150} y={185} label={t('products.NAPHTHA')} />
      <Pipe d="M830 300 H1146" />
      <ProductLabel x={1150} y={285} label={t('products.KEROSENE')} />
      <Pipe d="M830 400 H1146" />
      <ProductLabel x={1150} y={385} label={t('products.DIESEL')} />
      <Pipe d="M785 570 V605 H1146" hot />
      <ProductLabel x={1150} y={590} label={t('products.RESIDUE')} />

      <TagBox tag="P-101.FLOW" x={20} y={490} onOpen={onOpen} />
      <TagBox tag="P-101.DISCH_PRESS" x={160} y={490} onOpen={onOpen} digits={2} />
      <TagBox tag="P-101.VIB" x={20} y={538} onOpen={onOpen} digits={2} />
      <TagBox tag="P-101.BRG_TEMP" x={160} y={538} onOpen={onOpen} />
      <TagBox tag="P-101.CURRENT" x={20} y={586} onOpen={onOpen} />

      <TagBox tag="H-101.O2" x={270} y={110} onOpen={onOpen} digits={2} />
      <TagBox tag="H-101.FLUE_TEMP" x={270} y={158} onOpen={onOpen} />
      <TagBox tag="H-101.CO" x={270} y={206} onOpen={onOpen} />
      <TagBox tag="H-101.EFFICIENCY" x={462} y={110} onOpen={onOpen} />
      <TagBox tag="H-101.OUTLET_TEMP" x={512} y={282} onOpen={onOpen} />
      <TagBox tag="H-101.FUEL_FLOW" x={370} y={520} onOpen={onOpen} digits={2} />

      <TagBox tag="C-101.TOP_TEMP" x={600} y={60} onOpen={onOpen} />
      <TagBox tag="C-101.TOP_PRESS" x={600} y={108} onOpen={onOpen} digits={2} />
      <TagBox tag="C-101.TRAY10_TEMP" x={600} y={170} onOpen={onOpen} />
      <TagBox tag="C-101.TRAY20_TEMP" x={600} y={218} onOpen={onOpen} />
      <TagBox tag="C-101.FEED_FLOW" x={604} y={430} onOpen={onOpen} />
      <TagBox tag="C-101.BOTTOM_TEMP" x={600} y={510} onOpen={onOpen} />

      <TagBox tag="C-101.REFLUX_FLOW" x={850} y={140} onOpen={onOpen} />
      <TagBox tag="C-101.REFLUX_RATIO" x={850} y={46} onOpen={onOpen} digits={2} />
      <TagBox tag="C-101.LPG_FLOW" x={1100} y={110} onOpen={onOpen} />
      <TagBox tag="C-101.NAPHTHA_DRAW_TEMP" x={850} y={210} onOpen={onOpen} />
      <TagBox tag="C-101.NAPHTHA_FLOW" x={1000} y={210} onOpen={onOpen} />
      <TagBox tag="C-101.KERO_FLOW" x={1000} y={310} onOpen={onOpen} />
      <TagBox tag="C-101.DIESEL_FLOW" x={1000} y={410} onOpen={onOpen} />
      <TagBox tag="C-101.RESID_FLOW" x={1000} y={545} onOpen={onOpen} />
    </svg>
  )
}

export default function PidPage() {
  const { t } = useTranslation()
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const lastTs = useLive((state) => state.lastTs)
  const simClockH = useLive((state) => state.simClockH)
  const connection = useLive((state) => state.connection)

  return (
    <div className="stack">
      <PageHeader title={t('pid.title')} description={t('pid.description')} code="UI-02" />
      <Panel
        title={t('pid.unitTitle')}
        subtitle={t('pid.lastUpdate', { time: formatTime(lastTs), sim: formatSimClock(simClockH) })}
        actions={<span className="small muted">{t('pid.clickHint')}</span>}
      >
        {connection !== 'open' && lastTs === null && (
          <div className="alert warning" role="status" style={{ marginBottom: 12 }}>
            {t('pid.waitingForData')}
          </div>
        )}
        <div style={{ overflowX: 'auto' }}>
          <div style={{ minWidth: 900 }}>
            <PidDiagram onOpen={setSelectedTag} />
          </div>
        </div>
        <div className="legend" style={{ marginTop: 8 }}>
          <span>
            <span className="legend-swatch" style={{ background: 'var(--pipe)' }} />
            {t('pid.legend.process')}
          </span>
          <span>
            <span className="legend-swatch" style={{ background: 'var(--pipe-hot)' }} />
            {t('pid.legend.hot')}
          </span>
          <span>
            <span className="legend-swatch" style={{ background: 'var(--status-critical)' }} />
            {t('pid.legend.outOfRange')}
          </span>
        </div>
      </Panel>
      <TagTrendModal tag={selectedTag} onClose={() => setSelectedTag(null)} />
    </div>
  )
}
