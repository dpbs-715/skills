#!/usr/bin/env node
import { spawn } from 'node:child_process'
import console from 'node:console'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { appendFile, link, lstat, readFile, realpath, unlink, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import process from 'node:process'

// Fake SSH executes the received command locally, only within a temporary test
// setup. The actual installed rsync sends deltas over its normal shell protocol.
const [,, ...args] = process.argv
const tool = basename(process.argv[1])
const env = process.env
const fault = env.UPLOAD_TEST_FAULT
const last = args.at(-1)

async function run(command, args, extraEnv = {}) {
  const child = spawn(command, args, { stdio: 'inherit', env: { ...env, ...extraEnv } })
  const [status] = await once(child, 'close')
  return status ?? 1
}

switch (tool) {
  case 'ssh': {
    const hostIndex = args.indexOf('upload-fixture')
    if (hostIndex < 0) throw new Error('Unrecognized fixture SSH alias')
    const command = args.slice(hostIndex + 1).join(' ')
    const transfer = args.includes('--server')
    await appendFile(env.UPLOAD_TEST_CALLS, JSON.stringify({ args: args.slice(0, hostIndex),
      operation: transfer ? 'transfer' : command === '' ? 'socket' : command.startsWith('hostname') ? 'identity' : 'staging' }) + '\n')
    if (args.includes('-O') && args.includes('check')) break
    if (fault === 'untrusted-host') {
      console.error('Host key verification failed. SSH-TEST-SENTINEL')
      process.exitCode = 255
      break
    }
    if (transfer && fault === 'disconnect') {
      if (!last.startsWith(`${env.UPLOAD_TEST_STAGING}/.server-ops-upload-`) || !last.endsWith('/.partial'))
        throw new Error('Unexpected receiver destination')
      const source = await readFile(env.UPLOAD_TEST_SOURCE)
      await writeFile(last, source.subarray(0, source.length / 2))
      console.error('Connection reset by peer. SSH-TEST-SENTINEL')
      process.exitCode = 255
      break
    }
    process.exitCode = await run('/bin/sh', ['-c', command], { UPLOAD_TEST_REMOTE: '1' })
    if (process.exitCode === 0 && transfer && fault === 'corrupt') {
      const payload = await readFile(last)
      payload[0] ^= 0xff
      await writeFile(last, payload)
    }
    break
  }
  case 'rsync':
    if (args.includes('--version') && env.UPLOAD_TEST_REMOTE) {
      console.log(fault === 'old-receiver' ? 'openrsync: protocol version 29' : 'rsync  version 3.2.7  protocol version 31')
    }
    else process.exitCode = await run(env.UPLOAD_TEST_REAL_RSYNC, args)
    break
  case 'hostname': console.log('upload-fixture-01'); break
  case 'uname': console.log('Linux'); break
  case 'stat': {
    const stat = await lstat(last)
    const value = { '%u:%a': `${stat.uid}:${(stat.mode & 0o777).toString(8)}`, '%u:%h': `${stat.uid}:${stat.nlink}`,
      '%b': stat.blocks, '%s': stat.size }[args[1]]
    if (args[0] !== '-c' || value === undefined) throw new Error('Unexpected stat format')
    console.log(value)
    break
  }
  case 'realpath': console.log(await realpath(last)); break
  case 'df': console.log(`Avail\n${fault === 'no-space' ? 0 : 1_000_000_000}`); break
  case 'sha256sum': {
    const hash = createHash('sha256')
    for await (const chunk of process.stdin) hash.update(chunk)
    console.log(`${hash.digest('hex')}  -`)
    break
  }
  case 'flock':
    if (fault === 'busy') process.exitCode = 1
    else if (args.length > 2) process.exitCode = await run(args[2], args.slice(3))
    break
  case 'mv': {
    if (args[0] !== '-nT') throw new Error('Unexpected move mode')
    const source = args.at(-2)
    if (fault === 'late-conflict') await writeFile(last, 'keep this existing file', { flag: 'wx' })
    try { await link(source, last) }
    catch (error) {
      if (error.code === 'EEXIST') break // Emulate the older GNU no-clobber exit status.
      throw error
    }
    await unlink(source)
    break
  }
  default: throw new Error(`Unknown fixture executable: ${tool}`)
}
