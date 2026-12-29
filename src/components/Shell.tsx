import type { CSSProperties, ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { Icon } from './Icon'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

export interface NavItem { to: string; label: string; short?: string; ico: string; badge?: number; mobile?: boolean }

/** Staff-only "Viewing as" menu: the agency view, or any client's app as the owner sees it. */
export interface Switcher { clients: { id: string; name: string }[]; current: string }

/** A client's own logo and colors, so the app looks like theirs. */
export interface ShellBrand { logo: ReactNode; name: string; theme?: CSSProperties }

export const ICONS = {
  home: 'M3 11l9-7 9 7v9H3z',
  kit: 'M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.5-1.6 0-1.2 1-1.9 2-1.9H18a3 3 0 0 0 3-3A9 9 0 0 0 12 3z',
  channels: 'M4 5h16v10H4zM8 19h8',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  audit: 'M6 3h9l3 3v15H6zM9 13l2 2 4-4',
  queue: 'M4 6h16M4 12h16M4 18h10',
  reports: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  plan: 'M3 7h18v12H3zM3 11h18M7 15h4',
  photos: 'M4 8h4l1.5-3h5L16 8h4v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  order: 'M6 7h12l-1 13H7zM9 7a3 3 0 0 1 6 0',
  orders: 'M3 5h2l2.5 11h10L20 8H6.5M9 20a1 1 0 1 0 0 .01M17 20a1 1 0 1 0 0 .01',
  finance: 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  catalog: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  clients: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM22 19v-1a4 4 0 0 0-3-3.9M16 4.1a4 4 0 0 1 0 7.8',
}

function ViewAs({ sw, id }: { sw: Switcher; id: string }) {
  const nav = useNavigate()
  return (
    <div className="viewas">
      <label htmlFor={id}>Viewing as</label>
      <select id={id} value={sw.current} onChange={e => nav(e.target.value === 'agency' ? '/queue' : `/view/${e.target.value}/home`)}>
        <option value="agency">Agency</option>
        {sw.clients.map(c => <option key={c.id} value={c.id}>{c.name} (owner)</option>)}
      </select>
    </div>
  )
}

export function Shell({ nav, who, title, switcher, brand, children }: { nav: NavItem[]; who: ReactNode; title: string; switcher?: Switcher; brand?: ShellBrand; children: ReactNode }) {
  const { profile } = useAuth()
  const signOut = () => supabase.auth.signOut()
  return (
    <div className="shell" style={brand?.theme}>
      <div className="app">
        <aside className="side" aria-label="Main">
          {brand
            ? <div className="mark own">{brand.logo}<div>{brand.name}<small>Brand OS by Best Websites</small></div></div>
            : <div className="mark"><b>B</b><div>Brand OS<small>by Best Websites</small></div></div>}
          {switcher && <ViewAs sw={switcher} id="viewas-side" />}
          <nav className="nav">
            {nav.map(n => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? 'on' : '')}>
                <Icon d={n.ico} />{n.label}{n.badge ? <span>{n.badge}</span> : null}
              </NavLink>
            ))}
          </nav>
          <div className="who">
            {who}
            <div className="muted sm" style={{ color: 'var(--sideaccent)' }}>{profile?.email}</div>
            <button className="linkbtn" onClick={signOut}>Sign out</button>
          </div>
        </aside>
        <div>
          <header className="top">
            <div className="mark">{brand ? brand.logo : <b>B</b>}<div className="topwho">{title}</div></div>
            <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
              {switcher && <ViewAs sw={switcher} id="viewas-top" />}
              <button className="linkbtn" onClick={signOut}>Sign out</button>
            </div>
          </header>
          <main>{children}</main>
        </div>
      </div>
      <nav className="tabs" aria-label="Sections">
        {nav.filter(n => n.mobile !== false).map(n => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? 'on' : '')}><Icon d={n.ico} size={22} />{n.short ?? n.label}</NavLink>
        ))}
      </nav>
    </div>
  )
}

export const Loading = () => <div className="loading">Loading…</div>
export const ErrorBox = ({ msg }: { msg: string }) => <div className="card err" role="alert">Something went wrong: {msg}</div>
