export interface ListedClient { name: string; website: string; vertical: string }

const DOMAIN = /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i
const tidy = (w: string) => w.replace(/^https?:\/\//i, '').replace(/\/$/, '')
export const siteKey = (w: string) => tidy(w).replace(/^www\./i, '').toLowerCase()

/** One client per line: "Name, website, industry", or rows pasted from a spreadsheet.
 *  The website marks where the name ends, so "Smith, Jones & Co, smithjones.com" works. */
export function parseClientList(text: string, existing: { name: string; website: string }[]) {
  const names = new Set(existing.map(c => c.name.trim().toLowerCase()))
  const sites = new Set(existing.map(c => siteKey(c.website)).filter(Boolean))
  const add: ListedClient[] = [], skipped: string[] = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    const tabbed = line.includes('\t')
    const cells = line.split(tabbed ? '\t' : ',').map(c => c.trim())
    const at = cells.findIndex((c, i) => i > 0 && DOMAIN.test(c))
    // With no website: a spreadsheet row still has an industry column, a typed line is all name.
    const name = (at > 0 ? cells.slice(0, at) : tabbed ? cells.slice(0, 1) : cells).filter(Boolean).join(', ')
    const website = at > 0 ? tidy(cells[at]) : ''
    const vertical = (at > 0 ? cells.slice(at + 1) : tabbed ? cells.slice(1) : []).filter(Boolean).join(', ')
    if (!name || /^(name|client|business name|client name)$/i.test(name)) continue
    const key = siteKey(website)
    if (names.has(name.toLowerCase()) || (key && sites.has(key))) { skipped.push(name); continue }
    names.add(name.toLowerCase()); if (key) sites.add(key)
    add.push({ name, website, vertical })
  }
  return { add, skipped }
}
