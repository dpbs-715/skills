import { dirname, join, relative, sep } from 'node:path'
import { writeAtomic } from './atomicFiles.ts'
import { readKnowledgeText } from './knowledge.ts'
import { regularFileExists } from './privateFiles.ts'
import type { VaultNote } from './vault.ts'

const start = '<!-- knowledge:begin -->'
const end = '<!-- knowledge:end -->'
export const commandsPage = 'personal/常用命令导航.md'
const homePage = '首页.md'
const categories: Record<string, string> = {
  business: '业务知识', technology: '技术知识', tools: '工具使用', infrastructure: '基础设施', ai: 'AI',
  collections: '收藏资料', inbox: '收集箱',
}

export function navigationPath(path: string) {
  return path === homePage || path === commandsPage || path === 'personal/INDEX.md'
    || path === 'context/infrastructure/INDEX.md' || /^context\/projects\/[^/]+\/INDEX\.md$/.test(path)
}

function link(path: string, title: string, page = homePage) {
  const label = title.replace(/[\r\n|[\]<>]/g, ' ')
  if (/[#^[\]|\r\n]/.test(path)) {
    const target = relative(dirname(page), path).split(sep).map(encodeURIComponent).join('/')
    return `[${label}](<${target}>)`
  }
  return `[[${path.slice(0, -3)}|${label}]]`
}

function section(title: string, entries: string[]) {
  return entries.length ? `## ${title}\n\n${entries.map(item => `- ${item}`).join('\n')}` : ''
}

function grouped(notes: VaultNote[], page: string, labels: Record<string, string> = {}) {
  const depth = page.split('/').length - 1
  const groups = new Map<string, string[]>()
  for (const note of notes) {
    const group = note.path.split('/')[depth]
    const title = group.endsWith('.md') ? 'Overview' : Object.hasOwn(labels, group) ? labels[group] : group
    if (!groups.has(title)) groups.set(title, [])
    groups.get(title)!.push(link(note.path, note.title, page))
  }
  return [...groups].map(([title, entries]) => section(title, entries)).join('\n\n')
}

async function update(vault: string, path: string, heading: string, content: string) {
  const file = join(vault, path)
  const original = await regularFileExists(file) ? await readKnowledgeText(file) : null
  const text = original ?? `# ${heading}\n\n${start}\n${end}\n`
  const begin = text.indexOf(start)
  const stop = text.indexOf(end)
  if (begin < 0 && stop < 0) return // A user-owned page, not a generated one.
  if (begin < 0 || stop < begin || begin !== text.lastIndexOf(start) || stop !== text.lastIndexOf(end))
    throw new Error(`Ambiguous navigation markers in ${path}; not overwriting`)
  const next = `${text.slice(0, begin + start.length)}\n${content}\n${text.slice(stop)}`
  if (next !== original) await writeAtomic(file, next, original)
}

export async function refreshNavigation(vault: string, notes: VaultNote[], directories: Set<string>) {
  const personal = notes.filter(n => n.path.startsWith('personal/'))
  const shortcuts: string[] = []
  if (directories.has('personal')) {
    await update(vault, 'personal/INDEX.md', '个人知识', grouped(personal, 'personal/INDEX.md', categories))
    const commands = personal.filter(n => n.tags.includes('commands') || n.title.includes('常用命令'))
    await update(vault, commandsPage, '常用命令导航', grouped(commands, commandsPage, categories))
    shortcuts.push(link('personal/INDEX.md', '个人知识'), link(commandsPage, '常用命令'))
    for (const category of ['collections', 'inbox']) {
      for (const note of personal.filter(n => n.path.startsWith(`personal/${category}/`))) shortcuts.push(link(note.path, note.title))
    }
  }
  const projects = []
  for (const dir of directories) {
    if (!/^context\/projects\/[^/]+$/.test(dir) && dir !== 'context/infrastructure') continue
    const subset = notes.filter(note => note.path.startsWith(`${dir}/`))
    const path = `${dir}/INDEX.md`
    if (!subset.length && !await regularFileExists(join(vault, path))) continue
    const title = dir.split('/').at(-1)!
    await update(vault, path, title, grouped(subset, path))
    projects.push(link(path, dir === 'context/infrastructure' ? '基础设施' : title))
  }
  const topics = Object.entries(categories).filter(([id]) => !['inbox', 'collections'].includes(id)
    && personal.some(note => note.path.startsWith(`personal/${id}/`)))
    .map(([, title]) => `[[personal/INDEX#${title}|${title}]]`)
  const recent = [...personal].sort((a, b) => b.modified - a.modified).slice(0, 8)
  await update(vault, homePage, '我的知识库', [
    section('快捷入口', shortcuts), section('个人知识', topics), section('项目与基础设施', projects),
    section('最近更新', recent.map(note => link(note.path, note.title))),
  ].filter(Boolean).join('\n\n'))
}
