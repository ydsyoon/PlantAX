import { useEffect, useRef } from 'react'
import * as echarts from 'echarts/core'
import { BarChart, HeatmapChart, LineChart, ScatterChart } from 'echarts/charts'
import {
  AriaComponent,
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import type { EChartsCoreOption } from 'echarts/core'

echarts.use([
  LineChart,
  BarChart,
  HeatmapChart,
  ScatterChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkLineComponent,
  MarkAreaComponent,
  VisualMapComponent,
  DataZoomComponent,
  AriaComponent,
  SVGRenderer,
])

export type ChartOption = EChartsCoreOption

interface EChartProps {
  option: ChartOption
  height?: number | string
  ariaLabel: string
  className?: string
  onClick?: (params: { name?: string; seriesName?: string; data?: unknown; dataIndex?: number }) => void
}

export function EChart({ option, height = 260, ariaLabel, className, onClick }: EChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)
  const clickRef = useRef(onClick)

  useEffect(() => {
    clickRef.current = onClick
  }, [onClick])

  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    let chart: echarts.ECharts
    try {
      chart = echarts.init(element, undefined, { renderer: 'svg' })
    } catch {
      return
    }
    chartRef.current = chart
    chart.on('click', (params) => clickRef.current?.(params as Parameters<NonNullable<EChartProps['onClick']>>[0]))
    let observer: ResizeObserver | undefined
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => chart.resize())
      observer.observe(element)
    }
    return () => {
      observer?.disconnect()
      chart.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    try {
      chart.setOption({ aria: { enabled: true, label: { description: ariaLabel } }, animation: false, ...option }, { notMerge: true, lazyUpdate: true })
    } catch {
      return
    }
  }, [option, ariaLabel])

  return <div ref={containerRef} className={className} role="img" aria-label={ariaLabel} style={{ width: '100%', height }} />
}
