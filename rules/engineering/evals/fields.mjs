export function asList(value) {
  return Array.isArray(value) ? value : []
}

export function readList(text) {
  try {
    return asList(JSON.parse(text))
  }
  catch (error) {
    if (error instanceof SyntaxError) return []
    throw error
  }
}
