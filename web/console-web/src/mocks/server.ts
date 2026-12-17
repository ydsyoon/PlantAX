import { setupServer } from 'msw/node'
import { createHandlers } from './handlers'

export const mockServer = setupServer(...createHandlers())
