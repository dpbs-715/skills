#!/usr/bin/env node
import { execFile } from 'node:child_process'
import console from 'node:console'
import { chmod, copyFile, mkdtemp, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import { serverUrl as normalizeServer } from '../../../scripts/lib/integrationContracts.ts'
import { resolveProjectBinding } from '../../../scripts/lib/projectBindings.ts'
import { readScreenshot, screenshotIds } from './bugScreenshots.mjs'

const execFileAsync = promisify(execFile)
const requestTimeoutMs = 10_000
const commandTimeoutMs = 30_000
const maxOutputBytes = 16 * 1024 * 1024
const listOptions = new Set([
  '--fields', '--order-by', '--page', '--page-size', '--product', '--project',
  '--execution', '--browse-type', '--filters',
])
const numericOptions = new Set(['--page', '--page-size', '--product', '--project', '--execution'])
const readActions = new Set([
  'product list', 'product get', 'project list', 'project get',
  'bug list', 'bug get', 'my bugs',
])

function positiveId(value) {
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))
}

function parseArguments(args) {
  const [action, ...rest] = args
  if (!['profiles', 'inspect', 'run'].includes(action))
    throw new Error('Usage: connection.mjs profiles [--config path] | inspect [--root directory] [--workspace name] | run --root directory|--server URL --profile exact-key [--workspace name] [--config path] -- version|<resource> <read-action> [id/options]')
  const separator = rest.indexOf('--')
  const options = separator < 0 ? rest : rest.slice(0, separator)
  const command = separator < 0 ? [] : rest.slice(separator + 1)
  const parsed = { action, command }
  for (let index = 0; index < options.length; index += 2) {
    const option = options[index]
    const value = options[index + 1]
    if (!['--config', '--server', '--profile', '--root', '--workspace'].includes(option)
        || !value?.trim() || value.startsWith('--') || parsed[option.slice(2)] !== undefined)
      throw new Error('Expected unique --config, --server, and --profile options with nonempty values.')
    parsed[option.slice(2)] = value
  }
  if (action === 'profiles') {
    if (parsed.server || parsed.profile || parsed.root || parsed.workspace || separator >= 0)
      throw new Error('The profiles command only accepts --config.')
  }
  else if (action === 'inspect') {
    if (parsed.server || parsed.profile || parsed.config || separator >= 0)
      throw new Error('inspect accepts only --root and --workspace')
  }
  else {
    if ((!parsed.server && !parsed.root) || !parsed.profile)
      throw new Error('A repository server URL and exact profile key are required; run zentao-init first.')
    if (parsed.workspace && !parsed.root)
      throw new Error('--workspace requires --root for a bound read')
    if (parsed.server) parsed.server = normalizeServer(parsed.server)
    if (command[0] === 'bug' && command[1] === 'screenshot') {
      if (!parsed.root) throw new Error('Bug screenshot reads require --root.')
      if (command.length !== 4 || !positiveId(command[2]) || !positiveId(command[3]))
        throw new Error('Bug screenshot requires one Bug ID and one numeric image ID.')
    }
    else validateReadCommand(command)
  }
  return parsed
}

function validateReadCommand(command) {
  if (command[0] === 'version') {
    if (command.length !== 1)
      throw new Error('The version read does not accept arguments.')
    return
  }
  const [resource, action, target] = command
  if (!readActions.has(`${resource} ${action}`))
    throw new Error('Unsupported read action. Use product/project/bug list or get, or my bugs.')
  if (command.length === 3 && target === '--help') return
  if (action === 'get') {
    if (command.length !== 3 || !positiveId(target))
      throw new Error('Detail reads require exactly one positive numeric ID.')
    return
  }
  const seen = new Set()
  let index = 2
  while (index < command.length) {
    const argument = command[index++]
    const equal = argument.indexOf('=')
    const option = equal < 0 ? argument : argument.slice(0, equal)
    if (seen.has(option)) throw new Error('Duplicate read option.')
    seen.add(option)
    if (argument === '--all') continue
    if (!listOptions.has(option))
      throw new Error('Unsupported read argument. Actions and config/auth/request overrides are forbidden.')
    const value = equal < 0 ? command[index++] : argument.slice(equal + 1)
    if (!value || value.startsWith('-') || value.includes('\0'))
      throw new Error('Every read option requires a nonempty value that is not another option.')
    if (numericOptions.has(option) && !positiveId(value))
      throw new Error('Scope and pagination options require positive integers.')
    if (option === '--order-by' && !/^[a-z][a-z0-9]*_(asc|desc)$/i.test(value))
      throw new Error('The --order-by option requires a field_asc or field_desc value.')
    if (option === '--browse-type' && !/^[a-z]+$/i.test(value))
      throw new Error('The --browse-type option requires an alphabetic value.')
    if (option === '--fields' && !/^[a-z][a-z0-9_.]*(,[a-z][a-z0-9_.]*)*$/i.test(value))
      throw new Error('Expected comma-separated field names.')
    if (option === '--filters') {
      let filters
      try { filters = JSON.parse(value) }
      catch { throw new Error('The --filters option requires a JSON array of search conditions.') }
      if (!Array.isArray(filters))
        throw new Error('The --filters option requires a JSON array of search conditions.')
    }
  }
  if (seen.has('--all') && seen.has('--page'))
    throw new Error('Use either --all or --page.')
  const scopes = ['--product', '--project', '--execution'].filter(scope => seen.has(scope))
  if (scopes.length !== (resource === 'bug' ? 1 : 0))
    throw new Error('Only bug list requires exactly one scope.')
}

function configPath(explicitPath) {
  const configured = explicitPath ?? (process.env.ZENTAO_CONFIG_FILE?.trim() ? process.env.ZENTAO_CONFIG_FILE : undefined)
  if (!configured) {
    const xdg = process.env.XDG_CONFIG_HOME
    return join(xdg && isAbsolute(xdg) ? xdg : join(homedir(), '.config'), 'zentao', 'zentao.json')
  }
  const expanded = configured === '~'
    ? homedir()
    : /^~[/\\]/.test(configured) ? join(homedir(), configured.slice(2)) : configured
  return resolve(expanded)
}

function commandEnvironment() {
  const environment = { ...process.env, NO_COLOR: '1' }
  for (const key of Object.keys(environment))
    if (key.startsWith('ZENTAO_')) delete environment[key]
  return environment
}

function redactDiagnostic(message) {
  return message
    .replace(/(https?:\/\/)[^\s/@]+(?::[^\s/@]*)?@/gi, '$1[redacted]@')
    .replace(/\bBearer\s+[^\s"',;]+/gi, 'Bearer [redacted]')
    .replace(/((?:["']?)(?:token|access[_-]?token|refresh[_-]?token|password|passwd|authorization|cookie|api[_-]?key|secret|session[_-]?id)["']?\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;&}]+)/gi, '$1[redacted]')
    .slice(0, 4_000)
}

function cliFailure(error) {
  // Child-process errors can include the entire response. Only surface sanitized diagnostics.
  if (error.code === 'ENOENT') return new Error('zentao CLI is not installed or is not on PATH.')
  if (error.name === 'AbortError') return new Error('ZenTao request cancelled.')
  if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return new Error('ZenTao output exceeded the 16 MiB response limit.')
  if (error.killed) return new Error('ZenTao command timed out.')
  const outputs = [error.stderr, error.stdout].filter(output => typeof output === 'string' && output.trim())
  for (const output of outputs) {
    let failure
    try { failure = JSON.parse(output).error }
    catch { continue }
    if (!failure || typeof failure.message !== 'string') continue
    const code = /^E?\d{4}$/.test(String(failure.code)) ? `E${String(failure.code).replace(/^E/, '')}` : undefined
    const diagnosis = redactDiagnostic(failure.message)
    const guidance = code === 'E1006' ? ' No usable saved login; log in to the intended server with zentao login, then retry.' : ''
    return new Error(`ZenTao${code ? ` ${code}` : ''}: ${diagnosis}${guidance}`)
  }
  const output = outputs.join('\n')
  return new Error(output
    ? `ZenTao: ${redactDiagnostic(output)}`
    : `ZenTao command failed (${error.code ?? 'unknown exit status'}).`)
}

async function invokeCli(temporaryConfig, args, signal, profile) {
  try {
    const options = args[0] === '--version' ? [] : ['--format=json', '--no-input', '--timeout', String(requestTimeoutMs)]
    if (profile) options.push('--profile', profile)
    const result = await execFileAsync('zentao', ['--config', temporaryConfig, ...options, ...args], {
      env: commandEnvironment(), timeout: commandTimeoutMs, maxBuffer: maxOutputBytes,
      encoding: 'utf8', killSignal: 'SIGKILL', signal,
    })
    return result.stdout
  }
  catch (error) {
    throw cliFailure(error)
  }
}

function parseResult(output) {
  let result
  try { result = JSON.parse(output) }
  catch { throw new Error('ZenTao CLI returned invalid JSON. Check zentao-cli 0.9.3 or newer.') }
  if (result?.ok !== true || result.data == null || !result.meta || typeof result.meta !== 'object' || Array.isArray(result.meta))
    throw new Error('Invalid ZenTao CLI response. Expected {ok:true,data,meta}.')
  return result
}

async function profileMetadata(invoke) {
  const version = (await invoke(['--version'])).trim()
  const [major, minor, patch] = version.split('.').map(Number)
  if (!/^\d+\.\d+\.\d+$/.test(version) || (major === 0 && (minor < 9 || (minor === 9 && patch < 3))))
    throw new Error('ZenTao CLI 0.9.3 or newer is required. Check the CLI on the Node process PATH.')
  const { data } = parseResult(await invoke(['profile', 'list']))
  if (!Array.isArray(data)) throw new Error('ZenTao CLI returned an unsupported profile response.')
  const profiles = data.map(profile => {
    if (!profile || typeof profile.key !== 'string' || typeof profile.server !== 'string'
        || typeof profile.account !== 'string' || !profile.account || typeof profile.current !== 'boolean'
        || profile.key !== `${profile.account}@${profile.server}`)
      throw new Error('ZenTao CLI returned invalid profile metadata.')
    normalizeServer(profile.server)
    return { key: profile.key, server: profile.server, account: profile.account, current: profile.current }
  })
  if (!profiles.length)
    throw new Error('No saved login. Log in to the intended server with zentao login, then retry.')
  const active = profiles.filter(profile => profile.current)
  if (active.length > 1) throw new Error('Multiple current ZenTao profiles.')
  return { currentProfile: active[0]?.key ?? null, profiles }
}

async function readCommand(command, invoke, binding) {
  if (command.at(-1) === '--help') return { help: (await invoke(command)).trim() }
  if (command[0] === 'version') return parseResult(await invoke(command)).data
  if (command[1] === 'screenshot') {
    const { data: bug } = await readCommand(['bug', 'get', command[2]], invoke)
    return readScreenshot(bug, binding, Number(command[3]), async id =>
      parseResult(await invoke(['file', 'read', id])).data)
  }
  // Force full detail (including HTML and custom fields). Explicit --fields still wins on lists.
  const result = parseResult(await invoke(['--view=full', ...command]))
  const { data, meta } = result
  if (command[1] === 'get') {
    if (!['string', 'number'].includes(typeof data.id) || String(data.id) !== command[2])
      throw new Error('Missing or mismatched ZenTao detail ID.')
    if (binding && command[0] === 'bug') meta.screenshotIds = screenshotIds(data, binding)
  }
  else {
    if (!Array.isArray(data)) throw new Error('Expected a ZenTao list.')
    if (command.includes('--all') && (meta.processingScope !== 'all' || meta.hasMore !== false
        || meta.truncated !== false || meta.total !== data.length || meta.fetched !== data.length || meta.returned !== data.length))
      throw new Error('Incomplete ZenTao list. Verify pagination before using this result.')
  }
  return result
}

export async function run(args = process.argv.slice(2), { workspaceRoot } = {}) {
  const options = parseArguments(args)
  if (options.action === 'inspect' || (options.action === 'run' && options.root)) {
    const resolved = await resolveProjectBinding(options.root ?? process.cwd(), 'zentao', { root: workspaceRoot, workspace: options.workspace })
    if (options.action === 'inspect') return resolved
    if (!resolved.binding) throw new Error('ZenTao binding is missing; run zentao-init')
    if (options.server && options.server !== resolved.binding.server)
      throw new Error('Requested server conflicts with the effective binding; no request was sent')
    options.server = resolved.binding.server
    options.binding = resolved.binding
  }
  const directory = await mkdtemp(join(tmpdir(), 'zentao-connection-'))
  const temporaryConfig = join(directory, 'zentao.json')
  const controller = new globalThis.AbortController()
  const cancel = () => controller.abort()
  process.once('SIGINT', cancel)
  process.once('SIGTERM', cancel)
  try {
    await chmod(directory, 0o700)
    try {
      // Keep credentials opaque: only the CLI parses this private copy.
      await copyFile(configPath(options.config), temporaryConfig)
      await chmod(temporaryConfig, 0o600)
    }
    catch (error) {
      if (error.code === 'ENOENT')
        throw new Error('CLI configuration not found. Log in with zentao login or provide the correct --config path.', { cause: error })
      throw new Error('Unable to create a private copy of the CLI configuration.', { cause: error })
    }
    const invoke = (args, profile) => invokeCli(temporaryConfig, args, controller.signal, profile)
    const metadata = await profileMetadata(invoke)
    if (options.action === 'profiles') return metadata
    const matching = metadata.profiles.filter(profile => profile.key === options.profile)
    if (matching.length !== 1)
      throw new Error('Exact profile key is missing or duplicated. Select an existing full key with zentao-init.')
    if (normalizeServer(matching[0].server) !== options.server)
      throw new Error('The selected profile belongs to a different server than this repository.')
    const selected = args => invoke(args, options.profile)
    const { data: identity } = parseResult(await selected(['auth', 'status']))
    if (identity.source !== 'profile' || identity.account !== matching[0].account
        || normalizeServer(identity.server) !== options.server)
      throw new Error('CLI profile selection did not match the repository connection. No business request was sent.')
    return await readCommand(options.command, selected, options.binding)
  }
  finally {
    process.removeListener('SIGINT', cancel)
    process.removeListener('SIGTERM', cancel)
    await rm(directory, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  try {
    console.log(JSON.stringify(await run(), null, 2))
  }
  catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
