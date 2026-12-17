import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react'
import type { RouteObject } from 'react-router'
import { Loading } from '../components/StatusViews'
import { AppShell } from './AppShell'
import { NotFoundPage } from '../pages/NotFoundPage'

const OverviewPage = lazy(() => import('../pages/overview/OverviewPage'))
const PidPage = lazy(() => import('../pages/pid/PidPage'))
const AssetHealthPage = lazy(() => import('../pages/assets/AssetHealthPage'))
const WorkOrdersPage = lazy(() => import('../pages/workorders/WorkOrdersPage'))
const PermitsPage = lazy(() => import('../pages/permits/PermitsPage'))
const PermitDetailPage = lazy(() => import('../pages/permits/PermitDetailPage'))
const GasPpePage = lazy(() => import('../pages/gasppe/GasPpePage'))
const SoftSensorPage = lazy(() => import('../pages/softsensor/SoftSensorPage'))
const EnergyPage = lazy(() => import('../pages/energy/EnergyPage'))
const AssistantPage = lazy(() => import('../pages/assistant/AssistantPage'))
const TwinPage = lazy(() => import('../pages/twin/TwinPage'))
const ModelOpsPage = lazy(() => import('../pages/modelops/ModelOpsPage'))
const SimulatorPage = lazy(() => import('../pages/simulator/SimulatorPage'))

function withSuspense(Component: LazyExoticComponent<ComponentType>) {
  return (
    <Suspense fallback={<Loading />}>
      <Component />
    </Suspense>
  )
}

export const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: withSuspense(OverviewPage) },
      { path: 'pid', element: withSuspense(PidPage) },
      { path: 'assets', element: withSuspense(AssetHealthPage) },
      { path: 'work-orders', element: withSuspense(WorkOrdersPage) },
      { path: 'permits', element: withSuspense(PermitsPage) },
      { path: 'permits/:permitNo', element: withSuspense(PermitDetailPage) },
      { path: 'gas-ppe', element: withSuspense(GasPpePage) },
      { path: 'soft-sensor', element: withSuspense(SoftSensorPage) },
      { path: 'energy', element: withSuspense(EnergyPage) },
      { path: 'assistant', element: withSuspense(AssistantPage) },
      { path: 'twin', element: withSuspense(TwinPage) },
      { path: 'model-ops', element: withSuspense(ModelOpsPage) },
      { path: 'simulator', element: withSuspense(SimulatorPage) },
      { path: 'auth/callback', element: <Loading /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
