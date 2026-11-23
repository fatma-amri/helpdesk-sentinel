import { randomUUID } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { mkdir, writeFile } from 'node:fs/promises'
import { isIP } from 'node:net'
import path from 'node:path'
import { config } from '../config.js'
import { badRequest } from './errors.js'

export type AllowedMime = 'application/pdf' | 'image/png' | 'image/jpeg'

/** Identifie le type RÉEL du fichier par ses premiers octets (on ignore le nom et le Content-Type annoncés). */
export function sniffMime(buf: Buffer): AllowedMime | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf'
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  return null
}

const ext: Record<AllowedMime, string> = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg' }

/** Nom d'origine nettoyé, seulement pour l'affichage (jamais utilisé comme chemin). */
export function safeDisplayName(name: string) {
  return path.basename(name).replace(/[^\w.\- ()À-ÿ]/g, '_').slice(0, 100) || 'fichier'
}

export async function storeUpload(buf: Buffer, originalName: string) {
  if (buf.length > config.maxUploadBytes) throw badRequest('Fichier trop lourd : 5 Mo maximum.')
  const mime = sniffMime(buf)
  if (!mime) throw badRequest('Format refusé : PDF, PNG ou JPG uniquement.')
  await mkdir(config.uploadDir, { recursive: true })
  const storedName = `${randomUUID()}${ext[mime]}`
  await writeFile(path.join(config.uploadDir, storedName), buf, { mode: 0o640 })
  return { storedName, mime, size: buf.length, displayName: safeDisplayName(originalName) }
}

/** Chemin absolu d'un fichier stocké ; le nom vient de la base, et on vérifie qu'il reste dans le dossier. */
export function storedPath(storedName: string) {
  const root = path.resolve(config.uploadDir)
  const full = path.resolve(root, storedName)
  if (!full.startsWith(root + path.sep)) throw badRequest()
  return full
}

// ---------- Anti-SSRF ----------

export function isPrivate(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase()
    if (v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80')) return true
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    return mapped ? isPrivate(mapped[1]) : false
  }
  const [a, b] = ip.split('.').map(Number)
  return (
    a === 10 || a === 127 || a === 0 ||
    (a === 169 && b === 254) || // métadonnées cloud
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  )
}

/** Valide l'adresse avant toute requête : https, domaine autorisé, et résolution DNS hors réseau interne. */
export async function checkScreenshotUrl(raw: string): Promise<URL> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw badRequest('Adresse invalide.')
  }
  if (url.protocol !== 'https:') throw badRequest('Seules les adresses https:// sont acceptées.')
  if (url.username || url.password || (url.port && url.port !== '443')) throw badRequest('Adresse non autorisée.')
  if (!config.screenshotHosts.includes(url.hostname)) throw badRequest('Domaine non autorisé.')
  const addrs = await lookup(url.hostname, { all: true }).catch(() => [])
  if (addrs.length === 0 || addrs.some((a) => isPrivate(a.address))) throw badRequest('Adresse non autorisée.')
  return url
}

export async function fetchScreenshot(url: URL): Promise<Buffer> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 5000)
  try {
    // redirect: 'error' empêche un domaine autorisé de rediriger vers une adresse interne
    const res = await fetch(url, { redirect: 'error', signal: ctrl.signal })
    if (!res.ok) throw badRequest('Capture inaccessible.')
    const len = Number(res.headers.get('content-length') ?? 0)
    if (len > config.maxUploadBytes) throw badRequest('Fichier trop lourd : 5 Mo maximum.')
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length > config.maxUploadBytes) throw badRequest('Fichier trop lourd : 5 Mo maximum.')
    return buf
  } catch (err) {
    if (err instanceof Error && 'status' in err) throw err
    throw badRequest('Capture inaccessible.')
  } finally {
    clearTimeout(timer)
  }
}
