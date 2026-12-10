import type { ReactNode } from 'react'
import { NavLink, Link } from 'react-router-dom'
import { Icon } from './Icon'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

export interface NavItem { to: string; label: string; ico: string; badge?: number }

export const ICONS = {
  home: 'M3 11l9-7 9 7v9H3z',
  kit: 'M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.5-1.6 0-1.2 1-1.9 2-1.9H18a3 3 0 0 0 3-3A9 9 0 0 0 12 3z',
  channels: 'M4 5h16v10H4zM8 19h8',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  audit: 'M6 3h9l3 3v15H6zM9 13l2 2 4-4',
  queue: 'M4 6h16M4 12h16M4 18h10',
  reports: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  clients: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM22 19v-1a4 4 0 0 0-3-3.9M16 4.1a4 4 0 0 1 0 7.8',
}

export function Shell({ nav, who, roleSwitch, children }: { nav: NavItem[]; who: ReactNode; roleSwitch?: { client: string; agency: string; on: 'client' | 'agency' }; children: ReactNode }) {
  const { profile } = useAuth()
  const roles = roleSwitch && (
    <div className="role">
      <Link to={roleSwitch.client} className={roleSwitch.on === 'client' ? 'on' : ''}>Client</Link>
      <Link to={roleSwitch.agency} className={roleSwitch.on === 'agency' ? 'on' : ''}>Agency</Link>
    </div>
  )
  return (
    <>
      <div className="app">
        <aside className="side" aria-label="Main">
          <div className="mark"><b>B</b><div>Brand OS<small>by Best Websites</small></div></div>
          {roles}
          <nav className="nav">
            {nav.map(n => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? 'on' : '')}>
                <Icon d={n.ico} />{n.label}{n.badge ? <span>{n.badge}</span> : null}
              </NavLink>
            ))}
          </nav>
          <div className="who">
            {who}
            <div className="muted sm" style={{ color: '#C9B27A' }}>{profile?.email}</div>
            <button className="linkbtn" onClick={() => supabase.auth.signOut()}>Sign out</button>
          </div>
        </aside>
        <div>
          <header className="top"><div className="mark"><b>B</b><div>Brand OS</div></div>{roles}</header>
          <main>{children}</main>
        </div>
      </div>
      <nav className="tabs" aria-label="Sections">
        {nav.map(n => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? 'on' : '')}><Icon d={n.ico} size={22} />{n.label}</NavLink>
        ))}
      </nav>
    </>
  )
}

export const Loading = () => <div className="loading">Loading…</div>
export const ErrorBox = ({ msg }: { msg: string }) => <div className="card err" role="alert">Something went wrong: {msg}</div>
