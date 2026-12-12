import { parseDocument } from 'yaml'
import type { ValidationIssue } from './validation.ts'

export function validateMetadata(content: string, name: string, path: string, issues: ValidationIssue[]): void {
  const match = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(content.replaceAll('\r\n', '\n'))
  if (!match) {
    issues.push({ code: 'missing-frontmatter', path, message: 'Start SKILL.md with YAML frontmatter containing name and description.' })
    return
  }
  let fields: Record<string, unknown>
  try {
    const document = parseDocument(match[1])
    if (document.errors.length) throw new Error('Use valid YAML with unique keys.')
    const data: unknown = document.toJS()
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Use a YAML mapping.')
    fields = data as Record<string, unknown>
  }
  catch (error) {
    issues.push({ code: 'invalid-frontmatter', path, message: String(error) })
    return
  }
  for (const field of ['name', 'description']) {
    const value = fields[field]
    if (value === undefined || value === null || value === '')
      issues.push({ code: 'missing-frontmatter-field', path, message: `Add the required ${field} field.` })
    else if (typeof value !== 'string' || !value.trim())
      issues.push({ code: 'invalid-frontmatter-field', path, message: `Set ${field} to a non-empty string.` })
  }
  if (typeof fields.name === 'string' && fields.name.trim() && fields.name !== name)
    issues.push({ code: 'skill-name-mismatch', path, message: `Skill name must match the directory: expected ${name}, got ${fields.name}. Check the source mapping.` })
  if (fields.metadata !== undefined && (!fields.metadata || typeof fields.metadata !== 'object' || Array.isArray(fields.metadata)))
    issues.push({ code: 'invalid-frontmatter-field', path, message: 'Use a mapping for optional metadata.' })
}
