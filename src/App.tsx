import { Navigate, Route, Routes, useParams } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { configured, supabase } from './lib/supabase'
import { useClient } from './lib/clientData'
import { must, useData } from './lib/useData'
import { ClientCtx } from './pages/client/context'
import { ErrorBox, ICONS, Loading, Shell } from './components/Shell'
import Login, { ResetPassword } from './pages/Login'
import Home from './pages/client/Home'
import BrandKit from './pages/client/BrandKit'
import Channels from './pages/client/Channels'
import Search from './pages/client/Search'
import Audit from './pages/client/Audit'
import Queue from './pages/agency/Queue'
import Reports from './pages/agency/Reports'
import Clients from './pages/agency/Clients'
import ClientAdmin from './pages/agency/ClientAdmin'

export default function App() {
  const { session, profile, loading } = useAuth()
  if (!configured) return <Setup />
  if (loading) return <Loading />
  return (
    <Routes>
      <Route path="/reset" element={session ? <ResetPassword /> : <Navigate to="/" replace />} />
      {!session ? <Route path="*" element={<Login />} />
        : !profile ? <Route path="*" element={<NoProfile />} />
        : profile.role === 'staff' ? <Route path="*" element={<Agency />} />
        : profile.client_id ? <Route path="*" element={<ClientArea clientId={profile.client_id} base="" asStaff={false} />} />
        : <Route path="*" element={<NoClient />} />}
    </Routes>
  )
}

function ClientArea({ clientId, base, asStaff }: { clientId: string; base: string; asStaff: boolean }) {
  const { data, error, reload } = useClient(clientId)
  const nav = [
    { to: `${base}/home`, label: 'Home', ico: ICONS.home },
    { to: `${base}/kit`, label: 'Brand kit', ico: ICONS.kit },
    { to: `${base}/channels`, label: 'Channels', ico: ICONS.channels },
    { to: `${base}/search`, label: 'Search', ico: ICONS.search },
    { to: `${base}/audit`, label: 'Audit', ico: ICONS.audit },
  ]
  const who = data ? <><strong>{data.client.name}</strong>{data.client.plan} plan{asStaff && ' · viewing as staff'}</> : null
  return (
    <Shell nav={nav} who={who} roleSwitch={asStaff ? { client: `${base}/home`, agency: `/clients/${clientId}`, on: 'client' } : undefined}>
      {error ? <ErrorBox msg={error} /> : !data ? <Loading /> : (
        <ClientCtx.Provider value={{ base, data, reload, asStaff }}>
          <Routes>
            <Route path="home" element={<Home />} />
            <Route path="kit" element={<BrandKit />} />
            <Route path="channels" element={<Channels />} />
            <Route path="search" element={<Search />} />
            <Route path="audit" element={<Audit />} />
            <Route path="*" element={<Navigate to={`${base}/home`} replace />} />
          </Routes>
        </ClientCtx.Provider>
      )}
    </Shell>
  )
}

function StaffClientView() {
  const { id = '' } = useParams()
  return <ClientArea key={id} clientId={id} base={`/view/${id}`} asStaff />
}

function Agency() {
  const pending = useData(async () => {
    const { count, error } = await supabase.from('drafts').select('id', { count: 'exact', head: true }).eq('status', 'pending')
    if (error) throw error
    return count ?? 0
  }, [])
  const firstClient = useData(async () => (must(await supabase.from('clients').select('id').order('name').limit(1)) as { id: string }[])[0]?.id, [])
  const onChange = pending.reload
  const nav = [
    { to: '/queue', label: 'Queue', ico: ICONS.queue, badge: pending.data ?? 0 },
    { to: '/reports', label: 'Reports', ico: ICONS.reports },
    { to: '/clients', label: 'Clients', ico: ICONS.clients },
  ]
  return (
    <Routes>
      <Route path="/view/:id/*" element={<StaffClientView />} />
      <Route path="*" element={
        <Shell nav={nav} who={<><strong>Best Websites</strong>Agency view</>}
          roleSwitch={firstClient.data ? { client: `/view/${firstClient.data}/home`, agency: '/queue', on: 'agency' } : undefined}>
          <Routes>
            <Route path="/queue" element={<Queue onChange={onChange} />} />
            <Route path="/reports" element={<Reports onChange={onChange} />} />
            <Route path="/clients" element={<Clients />} />
            <Route path="/clients/:id" element={<ClientAdmin onChange={onChange} />} />
            <Route path="*" element={<Navigate to="/queue" replace />} />
          </Routes>
        </Shell>
      } />
    </Routes>
  )
}

function NoProfile() {
  const { profileError } = useAuth()
  return (
    <div className="auth"><div className="card">
      <h2 style={{ marginBottom: 10 }}>We couldn’t load your account</h2>
      <p>The database may not be fully set up yet. Run the latest file in <code>supabase/migrations</code> in the Supabase SQL Editor, then refresh.</p>
      {profileError && <p className="muted sm" style={{ marginTop: 8 }}>Details: {profileError}</p>}
      <div className="row" style={{ marginTop: 14 }}><button className="btn" onClick={() => location.reload()}>Refresh</button><button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button></div>
    </div></div>
  )
}

function NoClient() {
  const { profile } = useAuth()
  return (
    <div className="auth"><div className="card">
      <h2 style={{ marginBottom: 10 }}>You’re signed in</h2>
      <p>{profile?.email} isn’t linked to a business yet. Your Best Websites team will connect it, usually within a day. Refresh this page once they let you know.</p>
      <div className="row" style={{ marginTop: 14 }}><button className="btn" onClick={() => location.reload()}>Refresh</button><button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button></div>
    </div></div>
  )
}

function Setup() {
  return (
    <div className="auth"><div className="card">
      <h2 style={{ marginBottom: 10 }}>Connect Supabase</h2>
      <p>This site was built without its Supabase details. In Cloudflare Pages, go to <b>Settings &gt; Variables and Secrets</b> and add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then retry the latest deployment.</p>
    </div></div>
  )
}

