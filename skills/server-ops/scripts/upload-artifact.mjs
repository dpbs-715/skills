#!/usr/bin/env node
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import { lstat, readFile } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import process from 'node:process'
import { parseArgs, promisify } from 'node:util'

const exec = promisify(execFile)
const defaultTimeoutSeconds = 1800
const probeTimeoutSeconds = 30
const maxCommandOutput = 64 * 1024
const identifier = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const sha256Pattern = /^[a-f0-9]{64}$/
const rsyncOptions = ['--inplace', '--partial', '--ignore-times']
const commandEnv = Object.fromEntries(Object.entries({ ...process.env, LC_ALL: 'C' })
  .filter(([name]) => !name.startsWith('RSYNC_')))
const usage = `Usage: node upload-artifact.mjs --host <SSH-alias> --file <local-file> --staging-dir <private-remote-dir>
  [--expected-hostname <hostname>] [--control-socket <verified-socket>]
  [--basis-file <remote-old-file> --basis-sha256 <known-sha256>]
  [--timeout-seconds <seconds>] [--inspect]

Transfer one file to an existing, private release staging directory, not to a live path.
--inspect checks the transfer state without writing remote files. Default timeout: ${defaultTimeoutSeconds}s per staging/transfer command.`

const remoteErrors = {
  HOST_MISMATCH: 'The remote hostname changed or did not match the selected host.',
  REMOTE_TOOLS: 'The target needs Linux with GNU coreutils, flock, and a compatible GNU rsync receiver.',
  STAGING_DIR: 'Use an existing, canonical 0700 staging directory owned by the SSH account.',
  SLOT_CONFLICT: 'An existing transfer directory or file is unsafe or does not belong to this upload. No replacement was attempted.',
  SLOT_BUSY: 'This transfer is still in use. Inspect it again after the other operation has ended.',
  DISK_CHECK: 'Could not determine available space on the staging filesystem.',
  NO_SPACE: 'The staging filesystem does not have enough free space for this transfer.',
  BASIS_FILE: 'The explicitly selected basis must be a readable, canonical regular file.',
  BASIS_CHECKSUM: 'The basis file does not match the supplied SHA-256.',
  STAGING_WRITE: 'Could not prepare or finalize the task-owned staged file.',
  STAGED_CONFLICT: 'A completed staged file already exists but does not match. It was left unchanged.',
  CHECKSUM_MISMATCH: 'The staged bytes do not match the source SHA-256. No ready file was created.',
}

class UploadError extends Error {
  constructor(phase, code, message, details = {}) {
    super(message)
    Object.assign(this, { phase, code, details })
  }
}

function parseOptions(args) {
  const names = ['host', 'file', 'staging-dir', 'expected-hostname', 'control-socket', 'basis-file', 'basis-sha256', 'timeout-seconds']
  let parsed
  try {
    parsed = parseArgs({ args, allowPositionals: false, tokens: true, options: {
      ...Object.fromEntries(names.map(name => [name, { type: 'string' }])),
      inspect: { type: 'boolean' },
    } })
  }
  catch {
    throw new UploadError('input', 'USAGE', 'Invalid options. Use --help for the supported arguments.')
  }
  const optionNames = parsed.tokens.filter(token => token.kind === 'option').map(token => token.name)
  const { host, file, inspect, ...values } = parsed.values
  const staging = values['staging-dir']
  const expectedHostname = values['expected-hostname']
  const socket = values['control-socket']
  const basis = values['basis-file']
  const basisHash = values['basis-sha256']?.toLowerCase()
  const seconds = values['timeout-seconds'] ?? String(defaultTimeoutSeconds)
  if (new Set(optionNames).size !== optionNames.length || !host || !identifier.test(host)
    || !file || !identifier.test(basename(file)) || !isSafeAbsolutePath(staging)
    || (expectedHostname !== undefined && !identifier.test(expectedHostname))
    || (socket !== undefined && !isSafeAbsolutePath(socket))
    || ((basis !== undefined || basisHash !== undefined) && (!isSafeAbsolutePath(basis) || !sha256Pattern.test(basisHash ?? '')))
    || !/^\d{1,6}$/.test(seconds) || Number(seconds) < 1) {
    throw new UploadError('input', 'USAGE', 'Invalid or duplicate option. Use a valid alias, artifact filename, and absolute staging path. See --help.')
  }
  return { host, file: resolve(file), staging, expectedHostname, socket, basis, basisHash, inspect, seconds: Number(seconds) }
}

function isSafeAbsolutePath(path) {
  return typeof path === 'string' && path.startsWith('/') && path.slice(1).split('/').every(part => (
    /^[A-Za-z0-9._-]+$/.test(part) && part !== '.' && part !== '..'
  ))
}

const quote = value => `'${value.replaceAll("'", "'\\''")}'`

async function run(program, args, phase, seconds, { remoteWrite = false, remoteShell = false } = {}) {
  try {
    return (await exec(program, args, { env: commandEnv, encoding: 'utf8', timeout: seconds * 1000, maxBuffer: maxCommandOutput })).stdout
  }
  catch (error) {
    const details = remoteWrite ? { remoteOutcome: 'inspect-before-retry' } : {}
    if (typeof error.code === 'number') details.exitStatus = error.code
    if (error.code === 'ENOENT') throw new UploadError(phase, 'MISSING_TOOL', `${program} is not available locally.`, details)
    if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER')
      throw new UploadError(phase, 'OUTPUT_LIMIT', `${program} exceeded the diagnostic output limit.`, details)
    if (error.killed) throw new UploadError(phase, 'TIMEOUT', `${program} did not finish within the local deadline.`, details)
    const diagnostics = error.stderr ?? ''
    const reported = remoteShell && diagnostics.match(/^server-ops-upload:([A-Z_]+)\r?$/m)?.[1]
    if (reported && Object.hasOwn(remoteErrors, reported))
      throw new UploadError(phase, reported, remoteErrors[reported], details)
    if (/Host key verification failed|REMOTE HOST IDENTIFICATION HAS CHANGED|No .*host key is known/i.test(diagnostics))
      throw new UploadError(phase, 'SSH_HOST_TRUST', 'SSH could not verify a host key on the selected route.', details)
    if (/Permission denied \(|Too many authentication failures|mux_client_request_session|Control socket connect/i.test(diagnostics))
      throw new UploadError(phase, 'SSH_ACCESS', 'SSH access or the selected reusable connection is not available.', details)
    if (/Could not resolve hostname|Connection (?:timed out|refused|reset)|No route to host/i.test(diagnostics))
      throw new UploadError(phase, 'SSH_CONNECTION', 'Could not reach the selected SSH endpoint or jump host.', details)
    const code = phase === 'local-rsync' ? 'RSYNC_OPTIONS' : 'COMMAND_FAILED'
    throw new UploadError(phase, code, `${program} failed. No raw command output is included.`, details)
  }
}

async function sshArguments(options) {
  const args = ['-T', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
    '-o', 'ConnectTimeout=10', '-o', 'ConnectionAttempts=1', '-o', 'ServerAliveInterval=15',
    '-o', 'ServerAliveCountMax=2', '-o', 'ClearAllForwardings=yes', '-o', 'ForwardAgent=no',
    '-o', 'ForwardX11=no', '-o', 'ControlMaster=no']
  if (!options.socket) return [...args, '-o', 'ControlPath=none']
  const [socket, parent] = await Promise.all([lstat(options.socket), lstat(dirname(options.socket))]).catch(() => [])
  const uid = process.getuid?.()
  if (!socket?.isSocket() || socket.uid !== uid || !parent?.isDirectory() || parent.uid !== uid || (parent.mode & 0o077))
    throw new UploadError('identity', 'CONTROL_SOCKET', 'Use a current-user socket inside a current-user, owner-only directory.')
  const pinned = [...args, '-S', options.socket, '-o', 'ProxyCommand=false']
  await run('ssh', [...pinned, '-O', 'check', '--', options.host], 'identity', probeTimeoutSeconds)
  return pinned
}

async function sourceStat(file) {
  const stat = await lstat(file, { bigint: true }).catch(() => null)
  if (!stat?.isFile()) throw new UploadError('source', 'SOURCE_FILE', 'The source must be a local regular file, not a symlink.')
  return stat
}

function sameSource(before, after) {
  return ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs'].every(key => before[key] === after[key])
}

async function fingerprint(file) {
  const before = await sourceStat(file)
  const hash = createHash('sha256')
  try {
    for await (const chunk of createReadStream(file, { flags: constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK }))
      hash.update(chunk)
  }
  catch {
    throw new UploadError('source', 'SOURCE_READ', 'Could not read the selected artifact.')
  }
  await checkSource(file, before)
  return { stat: before, sha256: hash.digest('hex'), bytes: String(before.size) }
}

async function checkSource(file, before) {
  if (!sameSource(before, await sourceStat(file)))
    throw new UploadError('source', 'SOURCE_CHANGED', 'The source changed during this attempt. Inspect the old transfer before staging a new artifact.')
}

function transferState(output, phase) {
  const match = /^(absent|empty|ready|partial)(?: (\d+))?\n?$/.exec(output)
  if (!match || (match[1] === 'partial' && !match[2]) || (match[2] && !['partial', 'ready'].includes(match[1])))
    throw new UploadError(phase, 'REMOTE_RESPONSE', 'Did not receive a valid staging status. Inspect before any retry.')
  return { state: match[1], ...(match[2] ? { partialBytes: match[2] } : {}) }
}

async function upload(options) {
  const source = await fingerprint(options.file)
  const name = basename(options.file)
  const key = createHash('sha256').update(`${name}\n${source.sha256}`).digest('hex')
  const directory = `${options.staging}/.server-ops-upload-${key}`
  const part = `${directory}/.partial`
  const ready = `${directory}/${name}`
  const info = state => ({ ...state, bytes: source.bytes, sha256: source.sha256, remote: {
    directory: state.state === 'absent' ? null : directory,
    marker: state.state === 'absent' ? null : `${directory}/.upload-key`,
    partialFile: state.partialBytes !== undefined ? part : null,
    readyFile: state.state === 'ready' ? ready : null,
  } })

  await run('rsync', [...rsyncOptions, '--stats', '--version'], 'local-rsync', probeTimeoutSeconds)
  const ssh = await sshArguments(options)
  const probe = await run('ssh', [...ssh, '--', options.host, 'hostname && uname -s'], 'identity', probeTimeoutSeconds)
  const [hostname, platform, ...extra] = probe.trimEnd().split('\n')
  if (!identifier.test(hostname) || extra.length || (options.expectedHostname && hostname !== options.expectedHostname))
    throw new UploadError('identity', 'HOST_MISMATCH', remoteErrors.HOST_MISMATCH)
  if (platform !== 'Linux') throw new UploadError('identity', 'REMOTE_TOOLS', remoteErrors.REMOTE_TOOLS)

  const remoteHelper = await readFile(new URL('./upload-artifact-remote.sh', import.meta.url), 'utf8')
  const step = async (operation, phase, remoteWrite = false) => {
    const command = `sh -c ${quote(remoteHelper)} server-ops-upload ` + [operation, options.staging,
      name, key, source.sha256, source.bytes, hostname, options.basis ?? '', options.basisHash ?? ''].map(quote).join(' ')
    return transferState(await run('ssh', [...ssh, '--', options.host, command], phase, options.seconds,
      { remoteShell: true, remoteWrite }), phase)
  }

  const current = await step('inspect', 'preflight')
  if (options.inspect || current.state === 'ready') {
    await checkSource(options.file, source.stat)
    return info(current)
  }

  const prepared = await step('prepare', 'prepare', true)
  if (prepared.state === 'ready') {
    await checkSource(options.file, source.stat)
    return info(prepared)
  }
  if (prepared.state !== 'partial') throw new UploadError('prepare', 'REMOTE_RESPONSE', 'No safe partial file is available. Inspect before any retry.')
  await checkSource(options.file, source.stat)

  // openrsync tokenizes --rsync-path before handing it to ssh. Keep this
  // command word-split safe with only validated paths and hostname literals.
  const receiver = `set -f && test H$(hostname)H = H${hostname}H && test -d ${directory} && test ! -L ${directory}`
    + ` && test $(stat -c %u:%a -- ${directory}) = $(id -u):700`
    + ` && test -f ${part} && test ! -L ${part} && test $(stat -c %u:%h -- ${part}) = $(id -u):1`
    + ` && test ! -e ${ready} && test ! -L ${ready} && flock -n ${directory} rsync`
  const stats = await run('rsync', [...rsyncOptions, '--stats', '-e', ['ssh', ...ssh].join(' '),
    '--rsync-path', receiver, '--', options.file, `${options.host}:${part}`], 'transfer', options.seconds, { remoteWrite: true })
  await checkSource(options.file, source.stat)
  const finished = await step('finish', 'verify', true)
  if (finished.state !== 'ready') throw new UploadError('verify', 'REMOTE_RESPONSE', 'No verified staged file was reported. Inspect before any retry.')
  const sent = stats.match(/^Total (?:bytes sent|sent):\s*([\d,]+)(?: B)?\r?$/m)?.[1]?.replaceAll(',', '')
  return { ...info(finished), ...(sent ? { rsyncBytesSent: sent } : {}) }
}

try {
  const args = process.argv.slice(2)
  if (args.length === 0 || args.length === 1 && args[0] === '--help') console.log(usage)
  else console.log(JSON.stringify(await upload(parseOptions(args))))
}
catch (error) {
  // Child-process errors can contain private paths, arguments, or raw SSH banners.
  const result = error instanceof UploadError
    ? { phase: error.phase, code: error.code, message: error.message, ...error.details }
    : { phase: 'local', code: 'LOCAL_FAILURE', message: 'The helper failed locally. No raw diagnostics are included.' }
  console.error(JSON.stringify({ state: 'error', ...result }))
  process.exitCode = 1
}
