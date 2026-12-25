#!/usr/bin/env node

import process from 'node:process'
import { fileURLToPath } from 'node:url'

interface Command {
  summary: string
  run: (args: string[]) => Promise<void>
}

// Keep help, recovery and read-only workspace discovery independent of the installed role catalog.
const COMMANDS: Record<string, Command> = {
  status: { summary: 'Show skills, submodules and host installation differences', run: noArgs(async () => (await import('./commands/status.ts')).run()) },
  init: { summary: 'Create local overrides if missing and initialize vendor submodules', run: noArgs(async () => (await import('./commands/init.ts')).run()) },
  migrate: { summary: 'Preview legacy meta.ts migration [--base <old-template.ts>] [--write to back up and apply]', run: async args => (await import('./commands/migrate.ts')).run(args) },
  sync: { summary: 'Render locked submodule versions offline [--vendor <name>]', run: async args => (await import('./commands/sync.ts')).run(args) },
  update: { summary: 'Fetch, fast-forward, sync and stage updated gitlinks [--vendor <name>]', run: async args => (await import('./commands/sync.ts')).run(args, 'update') },
  link: { summary: 'Render and install [--target <dir> | [--adopt-matching-sections] [--permissions add|replace]]', run: async args => (await import('./commands/link.ts')).runLink(args) },
  unlink: { summary: 'Undo unchanged recorded settings, sections and links [--target <dir>]', run: async args => (await import('./commands/link.ts')).runUnlink(args) },
  check: { summary: 'Fetch submodules and report upstream updates', run: noArgs(async () => (await import('./commands/check.ts')).run()) },
  cleanup: { summary: 'Report unused submodules and generated skills; pass --yes to remove', run: async args => (await import('./commands/cleanup.ts')).run(args) },
  validate: { summary: 'Check sources, locked vendor bundles, roles and generated files (read-only)', run: async args => (await import('./commands/validate.ts')).run(args) },
  note: { summary: 'Private vault: search <query> [--decision-preview | --decision-execute <plan> --max-requests <n>] or list [--scope personal|context|life] [--project id] [--category name] [--tag tag] [--read-only], list --project id --source <member:path-or-symbol> (repeatable), reindex, add, migrate', run: async args => (await import('./commands/note.ts')).run(args) },
  release: { summary: 'Local release records: list <alias> | save <alias> --input <file|-> | cleanup <alias> [--yes]', run: async args => (await import('./commands/release.ts')).run(args) },
  handoff: { summary: 'Manual project checkpoints: save <id> --input - | list [--all] | resume|continue|done [id] [--cwd <path>] [--workspace <name>]', run: async args => (await import('./commands/handoff.ts')).run(args) },
  feedback: { summary: 'Control and save private local skill feedback', run: async args => (await import('./commands/feedback.ts')).run(args) },
  project: { summary: 'Discover related repositories and manage local workspace maps', run: async args => (await import('./commands/project.ts')).run(args) },
  spec: { summary: 'Workspace plans: init [--disable] [--framework <name>] [--storage <type> [--owner <member>] [--directory <path>]] | discover | list [--all] | resume <id> | new <id> [--title <title>] | decision <id> --what <choice> --why <reason> [--phase <phase>] [--evidence <ref>] [--result <result>] | archive <id>. Use --cwd <path> and --workspace <name> for scope, --use <candidate> for existing plans.', run: async args => (await import('./commands/spec.ts')).run(args) },
}

function noArgs(run: () => Promise<void>): Command['run'] {
  return args => {
    if (args.length) throw new Error(`Unknown argument: ${args[0]}`)
    return run()
  }
}

function printHelp(): void {
  const width = Math.max(...Object.keys(COMMANDS).map(name => name.length))
  const lines = Object.entries(COMMANDS)
    .map(([name, command]) => `  ${name.padEnd(width)}  ${command.summary}`)
    .join('\n')
  console.log(`Usage: pnpm skills <command>\n\nCommands:\n${lines}\n`)
}

async function main([name, ...args] = process.argv.slice(2)): Promise<void> {
  if (!name || name === 'help' || name === '--help' || name === '-h') {
    printHelp()
    return
  }
  if (!Object.hasOwn(COMMANDS, name)) {
    console.error(`Unknown command: ${name}`)
    printHelp()
    process.exitCode = 1
    return
  }
  const command = COMMANDS[name]
  if (args.includes('--help') || args.includes('-h')) {
    console.log(`pnpm skills ${name}: ${command.summary}`)
    return
  }
  await command.run(args)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
