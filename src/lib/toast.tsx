import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'

const Ctx = createContext<(t: string) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState('')
  const [show, setShow] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const toast = useCallback((t: string) => {
    setText(t); setShow(true)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setShow(false), 3600)
  }, [])
  return <Ctx.Provider value={toast}>{children}<div id="toast" className={show ? 'show' : ''} role="status" aria-live="polite">{text}</div></Ctx.Provider>
}

export const useToast = () => useContext(Ctx)
