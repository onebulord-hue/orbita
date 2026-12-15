import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'

export type Entry = {
  id: string
  user_id: string
  app: string
  kind: string
  title: string | null
  amount: number | null
  data: Record<string, any>
  occurred_at: string
  done: boolean
  source: string
  created_at: string
}

let seq = 0

/** Lista registros de um app, em tempo real (o que o Claude registra via MCP aparece na hora). */
export function useEntries(app: string, limit = 1000) {
  const [items, setItems] = useState<Entry[]>([])
  const [loading, setLoading] = useState(true)
  const alive = useRef(true)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('entries')
      .select('*')
      .eq('app', app)
      .order('occurred_at', { ascending: false })
      .limit(limit)
    if (!alive.current) return
    if (!error) setItems((data as Entry[]) || [])
    setLoading(false)
  }, [app, limit])

  useEffect(() => {
    alive.current = true
    load()
    const ch = supabase
      .channel(`entries-${app}-${++seq}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'entries', filter: `app=eq.${app}` }, () => load())
      .subscribe()
    const onFocus = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      alive.current = false
      supabase.removeChannel(ch)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [app, load])

  const add = async (e: Partial<Entry>) => {
    const { error } = await supabase.from('entries').insert({ app, source: 'app', ...e })
    if (error) throw error
    load()
  }
  const update = async (id: string, patch: Partial<Entry>) => {
    const { error } = await supabase.from('entries').update(patch).eq('id', id)
    if (error) throw error
    load()
  }
  const remove = async (id: string) => {
    setItems((xs) => xs.filter((x) => x.id !== id))
    await supabase.from('entries').delete().eq('id', id)
    load()
  }
  return { items, loading, add, update, remove, reload: load }
}
