import { useMemo } from 'react'
import { useTheme, type ThemeName } from './themeContext'

export interface ChartPalette {
  series: string[]
  text: string
  textSecondary: string
  grid: string
  axis: string
  surface: string
  good: string
  warning: string
  serious: string
  critical: string
  band: string
  sequential: string[]
}

const darkPalette: ChartPalette = {
  series: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
  text: '#eceff3',
  textSecondary: '#a3acb9',
  grid: '#2a313b',
  axis: '#4a5361',
  surface: '#151a21',
  good: '#0aac23',
  warning: '#fbb315',
  serious: '#f18a59',
  critical: '#dc3c3d',
  band: 'rgba(51, 140, 237, 0.22)',
  sequential: ['#1c222b', '#0e3d7e', '#1757ac', '#2370cd', '#338ced', '#6aabf1', '#b6d5f8'],
}

const lightPalette: ChartPalette = {
  series: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  text: '#191919',
  textSecondary: '#555d68',
  grid: '#e7e7e7',
  axis: '#c2c2c2',
  surface: '#ffffff',
  good: '#0aac23',
  warning: '#fbb315',
  serious: '#f18a59',
  critical: '#dc3c3d',
  band: 'rgba(37, 125, 224, 0.18)',
  sequential: ['#f6f8fa', '#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#0f4a96'],
}

export function paletteFor(theme: ThemeName): ChartPalette {
  return theme === 'light' ? lightPalette : darkPalette
}

export function useChartPalette(): ChartPalette {
  const { theme } = useTheme()
  return useMemo(() => paletteFor(theme), [theme])
}

export function baseAxis(palette: ChartPalette) {
  return {
    axisLine: { lineStyle: { color: palette.axis } },
    axisTick: { lineStyle: { color: palette.axis } },
    axisLabel: { color: palette.textSecondary, fontSize: 11 },
    splitLine: { lineStyle: { color: palette.grid } },
    nameTextStyle: { color: palette.textSecondary, fontSize: 11 },
  }
}

export function baseTooltip(palette: ChartPalette) {
  return {
    backgroundColor: palette.surface,
    borderColor: palette.axis,
    textStyle: { color: palette.text, fontSize: 12 },
  }
}
