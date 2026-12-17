export interface NavItem {
  path: string
  labelKey: string
  code?: string
  icon: string
}

export interface NavGroup {
  labelKey: string
  items: NavItem[]
}

export const NAV_GROUPS: NavGroup[] = [
  {
    labelKey: 'nav.group.operations',
    items: [
      { path: '/', labelKey: 'nav.overview', code: 'UI-01', icon: '◧' },
      { path: '/pid', labelKey: 'nav.pid', code: 'UI-02', icon: '⌬' },
      { path: '/twin', labelKey: 'nav.twin', code: 'UI-10', icon: '⬡' },
    ],
  },
  {
    labelKey: 'nav.group.assets',
    items: [
      { path: '/assets', labelKey: 'nav.assets', code: 'UI-03', icon: '◉' },
      { path: '/work-orders', labelKey: 'nav.workOrders', code: 'UI-04', icon: '▤' },
    ],
  },
  {
    labelKey: 'nav.group.safety',
    items: [
      { path: '/permits', labelKey: 'nav.permits', code: 'UI-05', icon: '✓' },
      { path: '/gas-ppe', labelKey: 'nav.gasPpe', code: 'UI-06', icon: '⚠' },
      { path: '/assistant', labelKey: 'nav.assistant', code: 'UI-09', icon: '✦' },
    ],
  },
  {
    labelKey: 'nav.group.optimization',
    items: [
      { path: '/soft-sensor', labelKey: 'nav.softSensor', code: 'UI-07', icon: '◬' },
      { path: '/energy', labelKey: 'nav.energy', code: 'UI-08', icon: 'ϟ' },
      { path: '/model-ops', labelKey: 'nav.modelOps', code: 'UI-11', icon: '⚙' },
    ],
  },
  {
    labelKey: 'nav.group.tools',
    items: [{ path: '/simulator', labelKey: 'nav.simulator', code: 'SIM', icon: '▶' }],
  },
]

export const ALL_NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items)

export function navItemForPath(pathname: string): NavItem | undefined {
  if (pathname === '/') return ALL_NAV_ITEMS[0]
  return ALL_NAV_ITEMS.filter((item) => item.path !== '/').find((item) => pathname === item.path || pathname.startsWith(`${item.path}/`))
}
