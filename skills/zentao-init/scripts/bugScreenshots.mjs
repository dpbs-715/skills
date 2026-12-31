import { Buffer } from 'node:buffer'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { URL } from 'node:url'

const rasterExtension = /^(?:png|jpe?g|gif|webp)$/i

function objectId(field) {
  const value = typeof field === 'object' && field !== null ? field.id : field
  if (value == null || value === '') return 0
  if (typeof value !== 'number' && typeof value !== 'string') return NaN
  return /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value)) ? Number(value) : NaN
}

function inScope(bug, binding) {
  const project = objectId(bug.project)
  const product = objectId(bug.product)
  if (project !== 0 && project !== binding.project.id) return false
  if (binding.product && product !== 0 && product !== binding.product.id) return false
  return project === binding.project.id || (project === 0 && product > 0 && product === binding.product?.id)
}

// Only extract numeric IDs. Never pass an issue-supplied path, URL or option to the CLI.
function embeddedImageId(src, server) {
  const placeholder = /^\{(\d+)\.(png|jpe?g|gif|webp)\}$/i.exec(src)
  if (placeholder) return placeholder[1]
  if (/[\\\s]/.test(src) || src.startsWith('//')) return
  const base = new URL(server + '/')
  if (/^\/file-read-\d+\.(png|jpe?g|gif|webp)$/i.test(src)) src = src.slice(1)
  let url
  try { url = new URL(src.replaceAll('&amp;', '&'), base) }
  catch { return }
  if (url.origin !== base.origin || url.username || url.password || !url.pathname.startsWith(base.pathname)) return
  const route = url.pathname.slice(base.pathname.length)
  const path = /^(?:index\.php\/)?file-read-(\d+)(?:\.(?:png|jpe?g|gif|webp))?$/i.exec(route)
  if (path) return path[1]
  if (route !== 'index.php' && route !== '') return
  const params = url.searchParams
  if ((params.get('m') ?? params.get('module')) === 'file' && (params.get('f') ?? params.get('method')) === 'read')
    return params.get('fileID')
}

export function screenshotIds(bug, binding) {
  if (!inScope(bug, binding)) return []
  const ids = new Set()
  for (const [tag] of String(bug.steps ?? '').matchAll(/<img\b[^<>]*>/gi)) {
    const source = /\ssrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(tag)
    if (!source) continue
    const id = objectId(embeddedImageId(source[1] ?? source[2] ?? source[3], binding.server))
    if (id > 0) ids.add(id)
  }
  for (const [key, file] of Object.entries(bug.files ?? {})) {
    if (!file || typeof file !== 'object') continue
    const id = objectId(file.id ?? (Array.isArray(bug.files) ? null : key))
    const extension = file.extension || (typeof file.title === 'string' && file.title.split('.').at(-1))
    if (id > 0 && rasterExtension.test(extension)) ids.add(id)
  }
  return [...ids]
}

function imageFormat(bytes) {
  if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png'
  if (bytes.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpg'
  if (/^GIF8[79]a$/.test(bytes.toString('latin1', 0, 6))) return 'gif'
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  throw new Error('ZenTao did not return a supported raster image.')
}

export async function readScreenshot(bug, binding, fileId, readFile) {
  if (!inScope(bug, binding)) throw new Error('Bug is outside the verified repository scope.')
  if (!screenshotIds(bug, binding).includes(fileId))
    throw new Error('Screenshot is not an image referenced by this Bug.')
  const content = await readFile(String(fileId))
  if (typeof content !== 'string') throw new Error('Invalid image response.')
  const bytes = Buffer.from(content, 'base64')
  const format = imageFormat(bytes)
  const directory = await mkdtemp(join(tmpdir(), 'zentao-screenshot-'))
  const path = join(directory, `${fileId}.${format}`)
  try {
    await writeFile(path, bytes, { flag: 'wx', mode: 0o600 })
    return { bugId: Number(bug.id), fileId, path, bytes: bytes.length }
  }
  catch (error) {
    await rm(directory, { recursive: true, force: true })
    throw error
  }
}
