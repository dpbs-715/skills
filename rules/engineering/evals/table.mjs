import { readList } from './fields.mjs'

export function tagSummary(row) {
  return readList(row.tags).join(', ')
}

export function importRows(text) {
  return JSON.parse(text).rows
}
