import { supabase } from './supabase'
import { load } from './image'
import { zip, type ZipFile } from './zip'

export type GoesOn = 'anywhere' | 'website' | 'google' | 'social'
export type Place = 'website' | 'google' | 'social' | 'print'
export interface Photo {
  id: string; client_id: string; batch_id: string; path: string; thumb_path: string | null; goes_on: GoesOn; note: string; description: string
  status: 'new' | 'used' | 'aside'; used_on: Place[]; uploaded_by: string | null; created_at: string
}
export interface ClientText { id: string; client_id: string; batch_id: string; page: string; body: string; status: Photo['status']; uploaded_by: string | null; created_at: string }
export interface Sent<T extends Photo> { id: string; client_id: string; uploaded_by: string | null; created_at: string; photos: T[]; texts: ClientText[] }
export type ShownPhoto = Photo & { thumb: string; full: string }

export const GOES_ON: [GoesOn, string][] = [['anywhere', 'Wherever you think is best'], ['website', 'My website'], ['google', 'My Google profile'], ['social', 'Facebook and Instagram']]
export const PLACES: [Place, string][] = [['website', 'Website'], ['google', 'Google profile'], ['social', 'Social pages'], ['print', 'Print']]
export const placeName = (p: Place) => PLACES.find(x => x[0] === p)?.[1] ?? p
export const PHOTO_TYPES = 'image/jpeg,image/png,image/webp,image/heic,image/heif'
const BUCKET = 'client-photos'
const MAX = 25 * 1024 * 1024

/** Says what to do when the database file for photos hasn't been run yet. */
export function photoError(msg: string) {
  return /client_photos|client_text|bucket not found/i.test(msg) && /not found|not find|does not exist/i.test(msg)
    ? 'Photos and wording aren’t switched on yet. Run 20261229000000_client_photos.sql in the Supabase SQL Editor.' : msg
}

function draw(img: HTMLImageElement, max: number, type: string, quality: number) {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k))
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('Couldn’t read that photo.'))), type, quality))
}

/** Web-ready copy (up to 3000 px, which also drops the photo's hidden location) and a small one for the grid. */
async function prepare(file: File): Promise<{ blob: Blob; ext: string; thumb: Blob | null }> {
  const heic = /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)
  const url = URL.createObjectURL(file)
  try {
    const img = await load(url)
    const png = file.type === 'image/png'
    const blob = await draw(img, 3000, png ? 'image/png' : 'image/jpeg', 0.9)
    if (blob.size > MAX) throw new Error('is over 25 MB')
    return { blob, ext: png ? 'png' : 'jpg', thumb: await draw(img, 480, png ? 'image/png' : 'image/jpeg', 0.8) }
  } catch (e) {
    // Most computers can't open iPhone HEIC photos, but the team can still use the original.
    if (!heic) throw (e as Error).message.startsWith('is over') ? e : new Error('couldn’t be opened. Try a JPG or PNG')
    if (file.size > MAX) throw new Error('is over 25 MB')
    return { blob: new Blob([file], { type: 'image/heic' }), ext: 'heic', thumb: null }
  } finally { URL.revokeObjectURL(url) }
}

export async function sendPhoto(file: File, to: { clientId: string; batch: string; goesOn: GoesOn; note: string; description: string }) {
  const { blob, ext, thumb } = await prepare(file)
  const name = `${to.clientId}/${crypto.randomUUID()}`
  const path = `${name}.${ext}`, thumbPath = thumb ? `${name}-small.${ext}` : null
  const put = async (p: string, b: Blob) => {
    const { error } = await supabase.storage.from(BUCKET).upload(p, b, { contentType: b.type })
    if (error) throw new Error(photoError(error.message))
  }
  await put(path, blob)
  if (thumb && thumbPath) await put(thumbPath, thumb)
  const { error } = await supabase.from('client_photos').insert({ client_id: to.clientId, batch_id: to.batch, path, thumb_path: thumbPath, goes_on: to.goesOn, note: to.note, description: to.description })
  if (error) {
    await supabase.storage.from(BUCKET).remove(thumbPath ? [path, thumbPath] : [path])
    throw new Error(photoError(error.message))
  }
}

/** Adds one-hour links, since the files are private. */
export async function withLinks(rows: Photo[]): Promise<ShownPhoto[]> {
  if (!rows.length) return []
  const paths = rows.flatMap(r => (r.thumb_path ? [r.path, r.thumb_path] : [r.path]))
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600)
  if (error) throw new Error(photoError(error.message))
  const url = new Map(data.map(d => [d.path, d.signedUrl]))
  return rows.map(r => ({ ...r, full: url.get(r.path) ?? '', thumb: (r.thumb_path && url.get(r.thumb_path)) || '' }))
}

export async function removePhoto(p: Photo) {
  const { data, error } = await supabase.from('client_photos').delete().eq('id', p.id).select('id')
  if (error) throw new Error(error.message)
  if (!data.length) throw new Error('Your team has already started using that photo. Ask them to take it down.')
  await supabase.storage.from(BUCKET).remove(p.thumb_path ? [p.path, p.thumb_path] : [p.path])
}

function save(blob: Blob, name: string) {
  const a = document.createElement('a'), url = URL.createObjectURL(blob)
  a.href = url; a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
const slug = (t: string, max = 60) => t.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, max).replace(/^-|-$/g, '')
const day = (iso: string) => new Date(iso).toLocaleDateString('en-CA')
async function fetchPhoto(p: Photo) {
  const { data, error } = await supabase.storage.from(BUCKET).download(p.path)
  if (error) throw new Error(error.message)
  return data
}
const fileName = (p: Photo, n?: number) => [day(p.created_at), n, slug(p.description).toLowerCase() || 'photo'].filter(Boolean).join('-') + '.' + p.path.split('.').pop()

export async function savePhoto(p: Photo, client: string) { save(await fetchPhoto(p), `${slug(client)}-${fileName(p)}`) }

/** One zip: a folder per client holding their photos, plus text.txt with every description, note and new wording. */
export async function saveZip(sets: Sent<Photo>[], cname: (id: string) => string, onStep: (t: string) => void) {
  const files: ZipFile[] = [], text = new Map<string, string[]>(), count = new Map<string, number>(), folders = new Map<string, string>()
  const total = sets.reduce((a, s) => a + s.photos.length, 0)
  for (const s of sets) {
    let folder = folders.get(s.client_id)
    if (!folder) {
      folder = slug(cname(s.client_id)) || 'Client'
      if ([...folders.values()].includes(folder)) folder += `-${s.client_id.slice(0, 4)}`
      folders.set(s.client_id, folder)
    }
    const lines = text.get(folder) ?? [cname(s.client_id)]
    text.set(folder, lines)
    lines.push('', `Sent ${day(s.created_at)}`)
    if (s.photos[0]?.note) lines.push(`Note: ${s.photos[0].note}`)
    for (const p of s.photos) {
      onStep(`Getting photo ${files.length + 1} of ${total}…`)
      const n = (count.get(folder) ?? 0) + 1; count.set(folder, n)
      const name = fileName(p, n)
      files.push({ name: `${folder}/${name}`, data: new Uint8Array(await (await fetchPhoto(p)).arrayBuffer()) })
      lines.push(`${name}: ${p.description || '(no description)'}`)
    }
    for (const t of s.texts) lines.push('', `New wording for ${t.page || 'their website'}:`, t.body)
  }
  for (const [folder, lines] of text) files.push({ name: `${folder}/text.txt`, data: new TextEncoder().encode(lines.join('\r\n').replace(/\r?\n/g, '\r\n')) })
  save(zip(files), `${folders.size === 1 ? [...folders.values()][0] : 'Client-photos'}-${day(new Date().toISOString())}.zip`)
}

/** Photos and wording that were sent together, newest first. */
export function together<T extends Photo>(photos: T[], texts: ClientText[]): Sent<T>[] {
  const m = new Map<string, Sent<T>>()
  const at = (r: Photo | ClientText) => {
    const s = m.get(r.batch_id) ?? { id: r.batch_id, client_id: r.client_id, uploaded_by: r.uploaded_by, created_at: r.created_at, photos: [], texts: [] }
    m.set(r.batch_id, s); return s
  }
  for (const p of photos) at(p).photos.push(p)
  for (const t of texts) at(t).texts.push(t)
  // Newest set first, but inside a set keep the order they picked, so "use the first one" makes sense.
  for (const s of m.values()) s.photos.sort((a, b) => a.created_at.localeCompare(b.created_at))
  return [...m.values()].sort((a, b) => b.created_at.localeCompare(a.created_at))
}
