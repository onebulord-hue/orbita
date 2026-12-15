import { useEffect, useState } from 'react'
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

  return (
    <>
      {session === undefined ? (
        <div className="splash"><img src="./favicon.svg" alt="" /></div>
      ) : !session ? (
        <AuthFlow />
      ) : (
        <VerifyGate key={session.user.id}>{TARGET === 'apk' ? <PhoneShell name={name} /> : <WideShell name={name} />}</VerifyGate>
      )}
      <UpdateGate />
    </>
  )
}
