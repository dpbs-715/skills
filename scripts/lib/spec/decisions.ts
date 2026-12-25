import { writeAtomic } from '../atomicFiles.ts'
import { nonempty } from '../integrationContracts.ts'
import { readKnowledgeText } from '../knowledge.ts'
import { containsCredentials, regularFileExists } from '../privateFiles.ts'

export const decisionFile = 'decisions.tsv'
const columns = ['phase', 'decision', 'why', 'evidence', 'result'] as const
const header = ['ts', ...columns].join('\t')
export type Decision = Partial<Record<typeof columns[number], string>>

export async function appendDecision(path: string, input: Decision) {
  const cells = columns.map(column => {
    const raw = input[column]
    if (raw === undefined && column !== 'decision' && column !== 'why') return ''
    const cell = nonempty(raw?.replace(/[\t\r\n]+/g, ' ').trim(), column)
    if (containsCredentials(cell)) throw new Error('Remove possible credentials from the decision')
    // Keep cells literal when opened in a spreadsheet.
    return /^[=+@-]/.test(cell) ? "'" + cell : cell
  })
  const previous = await regularFileExists(path) ? await readKnowledgeText(path) : null
  const source = previous ?? header
  const [first, ...rows] = source.replace(/\r?\n$/, '').split(/\r?\n/)
  if (first !== header || rows.some(row => row.split('\t').length !== columns.length + 1))
    throw new Error(`Unexpected ${decisionFile} format. Check the header and row widths before appending.`)
  const eol = source.includes('\r\n') ? '\r\n' : '\n'
  const row = [new Date().toISOString(), ...cells].join('\t') + eol
  await writeAtomic(path, source + (source.endsWith('\n') ? '' : eol) + row, previous)
}
