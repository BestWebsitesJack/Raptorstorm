import type { Client } from '../lib/types'

export const siteDomain = (c: Pick<Client, 'website'>) => c.website.replace(/^https?:\/\//, '').replace(/\/$/, '')

/** The client's real website in a browser window, with the phone version in front when there is one. */
export function SiteShot({ client, phone = true }: { client: Client; phone?: boolean }) {
  const domain = siteDomain(client)
  return (
    <div className={`shot${phone && client.site_shot_mobile_url ? ' both' : ''}`}>
      {client.site_shot_url && (
        <div className="frame">
          <div className="fbar"><i /><i /><i /><span>{domain}</span></div>
          <img src={client.site_shot_url} alt={`Home page of ${domain}`} />
        </div>
      )}
      {phone && client.site_shot_mobile_url && <div className="phone"><img src={client.site_shot_mobile_url} alt={`${domain} on a phone`} /></div>}
    </div>
  )
}
