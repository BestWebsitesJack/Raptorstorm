import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { configured, supabase } from './lib/supabase'
import { useClient } from './lib/clientData'
import { must, useData } from './lib/useData'
import { ClientCtx } from './pages/client/context'
import { Logo } from './components/Logo'
import { clientTheme } from './lib/theme'
import { ErrorBox, ICONS, Loading, Shell } from './components/Shell'
import Login, { ResetPassword } from './pages/Login'
import Home from './pages/client/Home'
import BrandKit from './pages/client/BrandKit'
import Channels from './pages/client/Channels'
import Search from './pages/client/Search'
import Audit from './pages/client/Audit'
import MyPlan from './pages/client/MyPlan'
import Order from './pages/client/Order'
import Photos from './pages/client/Photos'
import PhotoInbox from './pages/agency/Photos'
import Orders from './pages/agency/Orders'
import Catalog from './pages/agency/Catalog'
import Finance from './pages/agency/Finance'
import Plans from './pages/agency/Plans'
import { GoogleConnected } from './components/GoogleCard'
import PayNotice from './components/PayNotice'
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
        : profile.client_id ? <Route path="*" element={<ClientArea clientId={profile.client_id} base="" />} />
        : <Route path="*" element={<NoClient />} />}
    </Routes>
  )
}

type ClientRef = { id: string; name: string }

function ClientArea({ clientId, base, staffClients }: { clientId: string; base: string; staffClients?: ClientRef[] }) {
  const { data, error, reload } = useClient(clientId)
  const asStaff = !!staffClients
  const nav = [
    { to: `${base}/home`, label: 'Home', ico: ICONS.home },
    { to: `${base}/kit`, label: 'Brand kit', short: 'Brand', ico: ICONS.kit },
    { to: `${base}/photos`, label: 'Photos and wording', short: 'Photos', ico: ICONS.photos },
    { to: `${base}/channels`, label: 'Where you appear', short: 'Channels', ico: ICONS.channels, mobile: false },
    { to: `${base}/search`, label: 'Google report', short: 'Google', ico: ICONS.search },
    { to: `${base}/audit`, label: 'Monthly report', short: 'Report', ico: ICONS.audit, mobile: false },
    { to: `${base}/order`, label: 'Order', ico: ICONS.order },
    { to: `${base}/plan`, label: 'My plan', short: 'Plan', ico: ICONS.plan },
  ]
  const who = data ? <><strong>{data.client.name}</strong>{data.client.plan} plan</> : null
  return (
    <Shell nav={nav} who={who} title={data?.client.name ?? 'Brand OS'} switcher={staffClients && { clients: staffClients, current: clientId }}
      brand={data ? { logo: <Logo kit={data.kit} size={40} />, name: data.kit.name || data.client.name, theme: clientTheme(data.kit) } : undefined}>
      {asStaff && data && (
        <div className="preview-bar" role="status">
          <span><b>Previewing as the owner of {data.client.name}.</b> Nothing you do here is sent, except on the Photos and wording page.</span>
          <Link to={`/clients/${clientId}`}>Back to agency</Link>
        </div>
      )}
      {error ? <ErrorBox msg={error} /> : !data ? <Loading /> : (
        <ClientCtx.Provider value={{ base, data, reload, asStaff }}>
          <PayNotice />
          <Routes>
            <Route path="home" element={<Home />} />
            <Route path="kit" element={<BrandKit />} />
            <Route path="photos" element={<Photos />} />
            <Route path="channels" element={<Channels />} />
            <Route path="search" element={<Search />} />
            <Route path="audit" element={<Audit />} />
            <Route path="plan" element={<MyPlan />} />
            <Route path="order" element={<Order />} />
            <Route path="*" element={<Navigate to={`${base}/home`} replace />} />
          </Routes>
        </ClientCtx.Provider>
      )}
    </Shell>
  )
}

function StaffClientView({ clients }: { clients: ClientRef[] }) {
  const { id = '' } = useParams()
  return <ClientArea key={id} clientId={id} base={`/view/${id}`} staffClients={clients} />
}

function Agency() {
  const pending = useData(async () => {
    const [d, r] = await Promise.all([
      supabase.from('drafts').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('plan_requests').select('id', { count: 'exact', head: true }).eq('status', 'new'),
    ])
    if (d.error) throw d.error
    return (d.count ?? 0) + (r.count ?? 0)
  }, [])
  const newOrders = useData(async () => {
    const r = await supabase.from('orders').select('id', { count: 'exact', head: true }).in('status', ['quote_requested', 'requested'])
    return r.error ? 0 : r.count ?? 0
  }, [])
  const newPhotos = useData(async () => {
    const r = await Promise.all((['client_photos', 'client_texts'] as const).map(t => supabase.from(t).select('id', { count: 'exact', head: true }).eq('status', 'new')))
    return r.reduce((n, x) => n + (x.count ?? 0), 0)
  }, [])
  const clients = useData(async () => must(await supabase.from('clients').select('id,name').order('name')) as ClientRef[], [])
  const onChange = () => { pending.reload(); clients.reload(); newOrders.reload(); newPhotos.reload() }
  const nav = [
    { to: '/queue', label: 'To approve', short: 'Approve', ico: ICONS.queue, badge: pending.data ?? 0 },
    { to: '/orders', label: 'Orders', ico: ICONS.orders, badge: newOrders.data ?? 0 },
    { to: '/photos', label: 'Photos and wording', short: 'Photos', ico: ICONS.photos, badge: newPhotos.data ?? 0 },
    { to: '/reports', label: 'Reports', ico: ICONS.reports },
    { to: '/clients', label: 'Clients', ico: ICONS.clients },
    { to: '/finance', label: 'Finance', ico: ICONS.finance },
    { to: '/catalog', label: 'Catalog', ico: ICONS.catalog, mobile: false },
    { to: '/plans', label: 'Plans and pricing', short: 'Plans', ico: ICONS.plan },
  ]
  const list = clients.data ?? []
  return (
    <Routes>
      <Route path="/view/:id/*" element={<StaffClientView clients={list} />} />
      <Route path="*" element={
        <Shell nav={nav} who={<><strong>Best Websites</strong>Agency view</>} title="Best Websites" switcher={{ clients: list, current: 'agency' }}>
          <Routes>
            <Route path="/queue" element={<Queue onChange={onChange} />} />
            <Route path="/photos" element={<PhotoInbox clients={list} onChange={onChange} />} />
            <Route path="/reports" element={<Reports onChange={onChange} />} />
            <Route path="/clients" element={<Clients onChange={onChange} />} />
            <Route path="/clients/:id" element={<ClientAdmin onChange={onChange} />} />
            <Route path="/plans" element={<Plans />} />
            <Route path="/orders" element={<Orders onChange={onChange} />} />
            <Route path="/catalog" element={<Catalog />} />
            <Route path="/google-connected" element={<GoogleConnected />} />
            <Route path="/finance" element={<Finance />} />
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

