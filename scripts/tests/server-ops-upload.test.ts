import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { chmod, copyFile, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import test, { type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const helper = process.env.SERVER_OPS_TEST_HELPER ?? fileURLToPath(new URL('../../skills/server-ops/scripts/upload-artifact.mjs', import.meta.url))
const fixture = fileURLToPath(new URL('./fixtures/server-ops-remote.mjs', import.meta.url))
const rsync = spawnSync('which', ['rsync'], { encoding: 'utf8' }).stdout?.trim()
const skip = !rsync || spawnSync(rsync, ['--inplace', '--partial', '--ignore-times', '--version']).status !== 0
  ? 'No compatible local rsync for the loopback transport fixture' : false
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

async function setup(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'server-ops-upload-')))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bin = join(root, 'bin')
  const staging = join(root, 'staging')
  const localBuild = join(root, 'local build')
  await Promise.all([mkdir(bin), mkdir(staging, { mode: 0o700 }), mkdir(localBuild)])
  await Promise.all(['ssh', 'rsync', 'hostname', 'uname', 'stat', 'realpath', 'df', 'sha256sum', 'flock', 'mv'].map(async name => {
    await copyFile(fixture, join(bin, name))
    await chmod(join(bin, name), 0o700)
  }))
  const source = join(localBuild, 'app.jar')
  const old = join(root, 'running.jar')
  const rollback = join(root, 'rollback.jar')
  const calls = join(root, 'ssh.jsonl')
  const artifact = randomBytes(2 * 1024 * 1024)
  await Promise.all([writeFile(source, artifact), writeFile(old, 'running'), writeFile(rollback, 'rollback'), writeFile(calls, '')])
  const args = ['--host', 'upload-fixture', '--file', source, '--staging-dir', staging, '--expected-hostname', 'upload-fixture-01']
  const run = (extra: string[] = [], fault = '', input = args) => exec(process.execPath, [helper, ...input, ...extra], {
    timeout: 20_000,
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, UPLOAD_TEST_FAULT: fault, UPLOAD_TEST_CALLS: calls,
      UPLOAD_TEST_REAL_RSYNC: rsync, UPLOAD_TEST_SOURCE: source, UPLOAD_TEST_STAGING: staging },
  })
  const sshCalls = async (): Promise<Array<{ operation: string, args: string[] }>> => (
    (await readFile(calls, 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
  )
  return { root, staging, source, artifact, old, rollback, args, run, sshCalls }
}

function failsWith(phase: string, code: string, remoteOutcome?: string) {
  return (error: unknown) => {
    const stderr = (error as { stderr: string }).stderr
    const result = JSON.parse(stderr)
    assert.equal(result.phase, phase)
    assert.equal(result.code, code)
    if (remoteOutcome) assert.equal(result.remoteOutcome, remoteOutcome)
    assert.doesNotMatch(stderr, /SSH-TEST-SENTINEL/)
    return true
  }
}

test('rejects unsafe aliases, paths and duplicate or incomplete options before SSH', async t => {
  const c = await setup(t)
  for (const [index, invalid] of [[1, '-an-option'], [1, 'user@upload-fixture'], [5, `${c.staging}/../other`], [5, `${c.staging};command`]] as const) {
    const args = [...c.args]
    args[index] = invalid
    await assert.rejects(c.run([], '', args), failsWith('input', 'USAGE'))
  }
  await assert.rejects(c.run(['--host', 'second-alias']), failsWith('input', 'USAGE'))
  await assert.rejects(c.run(['--basis-file', c.old]), failsWith('input', 'USAGE'))
  assert.deepEqual(await c.sshCalls(), [])
})

test('checks host trust, expected hostname, prerequisites and free space before creating a slot', { skip }, async t => {
  const c = await setup(t)
  const args = [...c.args.slice(0, -1), 'wrong-host']
  await assert.rejects(c.run([], '', args), failsWith('identity', 'HOST_MISMATCH'))
  await assert.rejects(c.run([], 'untrusted-host'), failsWith('identity', 'SSH_HOST_TRUST'))
  await assert.rejects(c.run([], 'old-receiver'), failsWith('preflight', 'REMOTE_TOOLS'))
  await assert.rejects(c.run([], 'no-space'), failsWith('prepare', 'NO_SPACE', 'inspect-before-retry'))
  await assert.rejects(c.run(['--basis-file', c.old, '--basis-sha256', '0'.repeat(64)]), failsWith('prepare', 'BASIS_CHECKSUM'))
  const linked = join(c.root, 'linked-staging')
  await symlink(c.staging, linked)
  await assert.rejects(c.run(['--inspect'], '', [...c.args.slice(0, 5), linked, ...c.args.slice(6)]), failsWith('preflight', 'STAGING_DIR'))
  assert.deepEqual(await readdir(c.staging), [])
  assert.equal((await c.sshCalls()).filter(call => call.operation === 'transfer').length, 0)
})

test('stages and verifies a single file, does not reupload it, and preserves unrelated files', { skip }, async t => {
  const c = await setup(t)
  const other = join(c.staging, 'somebody-elses-file')
  await writeFile(other, 'not ours')
  const inspected = JSON.parse((await c.run(['--inspect'])).stdout)
  assert.equal(inspected.state, 'absent')
  assert.equal(inspected.remote.directory, null)
  assert.deepEqual(await readdir(c.staging), ['somebody-elses-file'])
  const ready = JSON.parse((await c.run()).stdout)
  assert.equal(ready.state, 'ready')
  assert.equal(ready.sha256, sha256(c.artifact))
  assert.equal(ready.remote.partialFile, null)
  assert.equal(ready.remote.readyFile, join(ready.remote.directory, 'app.jar'))
  assert.deepEqual(await readFile(ready.remote.readyFile), c.artifact)
  assert.deepEqual((await readdir(ready.remote.directory)).sort(), ['.upload-key', 'app.jar'])
  const repeat = JSON.parse((await c.run()).stdout)
  assert.equal(repeat.remote.readyFile, ready.remote.readyFile)
  await writeFile(ready.remote.readyFile, 'existing file is different now')
  await assert.rejects(c.run(), failsWith('preflight', 'STAGED_CONFLICT'))
  assert.equal((await c.sshCalls()).filter(call => call.operation === 'transfer').length, 1)
  assert.equal(await readFile(ready.remote.readyFile, 'utf8'), 'existing file is different now')
  assert.deepEqual(await readFile(c.source), c.artifact)
  assert.deepEqual(await Promise.all([c.old, c.rollback, other].map(path => readFile(path, 'utf8'))), ['running', 'rollback', 'not ours'])
})

test('a broken transport is not retried automatically; after read-only inspection rsync really reuses the saved prefix', { skip }, async t => {
  const c = await setup(t)
  await assert.rejects(c.run([], 'disconnect'), error => {
    const stderr = (error as { stderr: string }).stderr
    const result = JSON.parse(stderr)
    assert.equal(result.phase, 'transfer')
    assert.equal(result.remoteOutcome, 'inspect-before-retry')
    assert.doesNotMatch(stderr, /SSH-TEST-SENTINEL/)
    return true
  })
  await assert.rejects(c.run(['--inspect'], 'busy'), failsWith('preflight', 'SLOT_BUSY'))
  const pending = JSON.parse((await c.run(['--inspect'], 'no-space')).stdout)
  assert.equal(pending.state, 'partial')
  assert.equal(pending.remote.readyFile, null)
  assert.equal(Number(pending.partialBytes), c.artifact.length / 2)
  assert.deepEqual(await readFile(pending.remote.partialFile), c.artifact.subarray(0, c.artifact.length / 2))
  assert.equal((await c.sshCalls()).filter(call => call.operation === 'transfer').length, 1)
  const ready = JSON.parse((await c.run()).stdout)
  assert.equal(ready.state, 'ready')
  assert.equal(ready.remote.directory, pending.remote.directory)
  assert.ok(Number(ready.rsyncBytesSent) < c.artifact.length * 0.75, 'The sender must not resend the saved half')
  assert.deepEqual(await readFile(ready.remote.readyFile), c.artifact)
})

test('a verified read-only basis drives a real delta and a pinned socket is used on every SSH call', { skip }, async t => {
  const c = await setup(t)
  const dir = await mkdtemp('/tmp/upload-socket-')
  const socket = join(dir, 'control')
  const server = createServer()
  server.listen(socket)
  await once(server, 'listening')
  t.after(async () => {
    const closed = once(server, 'close')
    server.close()
    await closed
    await rm(dir, { recursive: true, force: true })
  })
  const basis = Buffer.from(c.artifact)
  basis.fill(42, 256_000, 260_000)
  await writeFile(c.old, basis)
  const ready = JSON.parse((await c.run(['--control-socket', socket, '--basis-file', c.old, '--basis-sha256', sha256(basis)])).stdout)
  assert.equal(ready.state, 'ready')
  assert.deepEqual(await readFile(ready.remote.readyFile), c.artifact)
  assert.ok(Number(ready.rsyncBytesSent) < c.artifact.length / 10, 'The sender must use the verified old content')
  assert.deepEqual(await readFile(c.old), basis)
  const calls = await c.sshCalls()
  assert.ok(calls.some(call => call.operation === 'transfer'))
  for (const call of calls) {
    assert.equal(call.args[call.args.indexOf('-S') + 1], socket)
    assert.ok(call.args.includes('ProxyCommand=false'))
    assert.ok(call.args.includes('StrictHostKeyChecking=yes'))
  }
})

test('failed SHA-256 verification preserves the partial and does not report a ready artifact', { skip }, async t => {
  const c = await setup(t)
  await assert.rejects(c.run([], 'corrupt'), failsWith('verify', 'CHECKSUM_MISMATCH', 'inspect-before-retry'))
  const info = JSON.parse((await c.run(['--inspect'])).stdout)
  assert.equal(info.state, 'partial')
  assert.equal(info.remote.readyFile, null)
  assert.equal(Number(info.partialBytes), c.artifact.length)
  assert.equal((await readFile(info.remote.partialFile))[0], c.artifact[0] ^ 0xff)
})

test('a destination created before final rename is never clobbered even if mv returns success', { skip }, async t => {
  const c = await setup(t)
  await assert.rejects(c.run([], 'late-conflict'), failsWith('verify', 'STAGED_CONFLICT', 'inspect-before-retry'))
  const [slot] = await readdir(c.staging)
  assert.equal(await readFile(join(c.staging, slot, 'app.jar'), 'utf8'), 'keep this existing file')
  assert.deepEqual(await readFile(join(c.staging, slot, '.partial')), c.artifact)
})
