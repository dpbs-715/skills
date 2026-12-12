import process from 'node:process'

import { type ValidationOptions, type ValidationResult, validateSkills } from '../lib/validation.ts'

function printValidationResult(result: ValidationResult): void {
  for (const issue of result.issues)
    console.log(`${issue.severity ?? 'error'} [${issue.code}] ${issue.path}: ${issue.message}`)
  if (result.ok) console.log('Validation passed.')
  else process.exitCode = 1
}

export async function run(args: string[] = [], options: ValidationOptions = {}): Promise<void> {
  if (args.length > 0)
    throw new Error(`Unknown argument: ${args[0]}`)

  printValidationResult(await validateSkills(options))
}
