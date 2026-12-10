import { createContext, useContext } from 'react'
import type { ClientBundle } from '../../lib/clientData'

export interface ClientCtxValue { base: string; data: ClientBundle; reload: () => void; asStaff: boolean }
export const ClientCtx = createContext<ClientCtxValue | null>(null)
export const useClientCtx = () => useContext(ClientCtx)!
