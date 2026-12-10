import { useCallback, useEffect, useState } from 'react'

/** Runs an async loader, re-running when deps change. Returns data, error and a reload(). */
export function useData<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps)
  useEffect(() => {
    let live = true
    run().then(d => { if (live) { setData(d); setError(null) } }, e => { if (live) setError(e?.message || String(e)) })
    return () => { live = false }
  }, [run, tick])
  return { data, error, reload: () => setTick(t => t + 1) }
}

/** Throw on Supabase errors so useData can surface them. */
export function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}
