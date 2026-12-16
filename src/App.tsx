import { useEffect, useState } from 'react'
import '@fontsource-variable/manrope'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { TARGET } from './lib/config'
import { AuthFlow } from './shell/AuthFlow'
import { PhoneShell } from './shell/PhoneShell'
import { WideShell } from './shell/WideShell'
import { UpdateGate } from './shell/UpdateGate'
import { VerifyGate } from './shell/VerifyGate'

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const name = session?.user?.user_metadata?.name || session?.user?.email || ''
  // celular (APK ou site em tela estreita) usa o visual de celular; iPad/computador, barra lateral
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 819px)').matches)
  useEffect(() => {
    const m = matchMedia('(max-width: 819px)')
    const on = () => setNarrow(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])

  return (
    <>
      {session === undefined ? (
        <div className="splash"><img src="./favicon.svg" alt="" /></div>
      ) : !session ? (
        <AuthFlow />
      ) : (
        <VerifyGate key={session.user.id}>{TARGET === 'apk' || narrow ? <PhoneShell name={name} /> : <WideShell name={name} />}</VerifyGate>
      )}
      <UpdateGate />
    </>
  )
}
