import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { access, chmod, copyFile, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const helper = fileURLToPath(new URL('../../skills/zentao-init/scripts/connection.mjs', import.meta.url))
const fixture = fileURLToPath(new URL('./fixtures/zentao-cli.mjs', import.meta.url))
const serverA = 'https://a.example.test/zentao'
const serverB = 'https://b.example.test/zentao'
const profileA = `alice@${serverA}`
const profileB = `bob@${serverB}`

async function setup(t: { after: (cleanup: () => Promise<void>) => void }, login: 'saved' | 'empty' | 'missing-token' = 'saved') {
  const directory = await mkdtemp(join(tmpdir(), 'zentao-connection-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const bin = join(directory, 'bin')
  await mkdir(bin)
  await copyFile(fixture, join(bin, 'zentao'))
  await chmod(join(bin, 'zentao'), 0o700)
  const config = join(directory, 'source.json')
  const log = join(directory, 'calls.jsonl')
  const source = JSON.stringify({
    currentProfile: profileA,
    profiles: login === 'empty' ? [] : [
      { key: profileA, server: serverA, account: 'alice', token: login === 'saved' ? 'imaginary-secret-token' : undefined },
      { key: profileB, server: serverB, account: 'bob', token: login === 'saved' ? 'imaginary-secret-token' : undefined },
    ],
    unknownFutureField: { keep: true },
  })
  await writeFile(config, source)
  const env = {
    ...process.env, PATH: `${bin}:${process.env.PATH}`, FAKE_ZENTAO_LOG: log,
    ZENTAO_CONFIG_FILE: config, ZENTAO_URL: 'https://unrelated.example.test',
    ZENTAO_ACCOUNT: 'unrelated', ZENTAO_PASSWORD: 'imaginary-password', ZENTAO_TOKEN: 'imaginary-token', ZENTAO_BASIC_PASSWORD: 'fake-proxy-password',
  }
  const execute = (args: string[], overrides: NodeJS.ProcessEnv = {}, entry = helper) => execFileAsync(process.execPath, [entry, ...args], {
    env: { ...env, ...overrides }, encoding: 'utf8', timeout: 10_000,
  })
  const calls = async (): Promise<{ path: string, command: string[] }[]> => {
    try {
      return (await readFile(log, 'utf8')).trim().split('\n').map(line => JSON.parse(line))
    }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
  }
  const checkCleanup = async () => {
    assert.equal(await readFile(config, 'utf8'), source)
    for (const call of await calls())
      await assert.rejects(access(dirname(call.path)), { code: 'ENOENT' })
  }
  return { directory, config, execute, calls, checkCleanup }
}

function readArgs(server: string, profile: string, command = ['bug', 'get', '7']) {
  return ['run', '--server', server, '--profile', profile, '--', ...command]
}

test('isolates simultaneous A/B reads with identical IDs and preserves global config', async t => {
  const context = await setup(t)
  const results = await Promise.all([
    context.execute(readArgs('https://A.example.test:443/zentao///', profileA)),
    context.execute(readArgs(serverB, profileB)),
  ])
  assert.deepEqual(results.map(result => {
    const { ok, data: { id, server, account } } = JSON.parse(result.stdout)
    assert.equal(ok, true)
    return { id, server, account }
  }), [
    { id: 7, server: serverA, account: 'alice' },
    { id: 7, server: serverB, account: 'bob' },
  ])
  const calls = await context.calls()
  assert.equal(new Set(calls.map(call => call.path)).size, 2)
  assert.equal(calls.filter(call => call.command[0] === 'bug').length, 2)
  await context.checkCleanup()
})

test('profiles uses a copy and exposes metadata without credentials', async t => {
  const context = await setup(t)
  const result = await context.execute(['profiles', '--config', context.config], { ZENTAO_CONFIG_FILE: '/missing/ignored.json' })
  assert.equal(JSON.parse(result.stdout).profiles.length, 2)
  assert.ok(!result.stdout.includes('token'))
  assert.ok(!result.stdout.includes('imaginary-secret'))
  await context.checkCleanup()
})

test('returns action help after selecting the repository profile', async t => {
  const context = await setup(t)
  const result = await context.execute(readArgs(serverB, profileB, ['bug', 'get', '--help']))
  assert.deepEqual(JSON.parse(result.stdout), { help: 'Help for bug get' })
  const calls = await context.calls()
  assert.deepEqual(calls.at(-1)?.command, ['bug', 'get', '--help'])
  await context.checkCleanup()
})

test('reports offline CLI and SDK versions without inferring a server version', async t => {
  const context = await setup(t)
  const result = await context.execute(readArgs(serverB, profileB, ['version']))
  assert.deepEqual(JSON.parse(result.stdout), { cli: '0.9.3', sdk: '0.9.16', runtime: 'Node 24' })
  const calls = await context.calls()
  assert.deepEqual(calls.at(-1)?.command, ['version'])
  await context.checkCleanup()
})

test('forwards my bugs reads with browse-type, order-by, and filters to the bound profile', async t => {
  const context = await setup(t)
  const filters = JSON.stringify([{ field: 'status', operator: '=', value: 'active' }])
  const command = ['my', 'bugs', '--browse-type=assignedTo', '--order-by=id_asc', `--filters=${filters}`, '--all', '--page-size=200', '--fields=id,title,project']
  const result = await context.execute(readArgs(serverA, profileA, command))
  assert.deepEqual(JSON.parse(result.stdout), {
    ok: true, data: [{ id: 7, server: serverA, account: 'alice' }],
    meta: { total: 1, fetched: 1, returned: 1, hasMore: false, truncated: false, processingScope: 'all' },
  })
  const calls = await context.calls()
  assert.deepEqual(calls.at(-1)?.command, command)
  await context.checkCleanup()
})

test('returns my subcommand help after selecting the repository profile', async t => {
  const context = await setup(t)
  const result = await context.execute(readArgs(serverA, profileA, ['my', 'bugs', '--help']))
  assert.deepEqual(JSON.parse(result.stdout), { help: 'Help for my bugs' })
  await context.checkCleanup()
})

test('rejects unsupported my subcommands, version arguments, and malformed filters before invoking CLI', async t => {
  const context = await setup(t)
  for (const command of [
    ['my', 'tasks'], ['my'], ['version', '--format=json'], ['version', 'extra'],
    ['my', 'bugs', '--browse-type=1'], ['my', 'bugs', '--filters={}'], ['my', 'bugs', '--filters', 'not-json'],
  ])
    await assert.rejects(context.execute(readArgs(serverA, profileA, command)))
  assert.deepEqual(await context.calls(), [])
  await context.checkCleanup()
})

test('rejects missing profiles, account aliases, server mismatches, and a mismatched effective profile before API calls', async t => {
  const context = await setup(t)
  for (const args of [
    readArgs(serverB, profileA),
    readArgs(serverA, 'alice'),
    readArgs(serverA, 'missing@https://a.example.test/zentao'),
    readArgs('https://a.example.test/another-installation', profileA),
  ])
    await assert.rejects(context.execute(args), /different server|Exact profile key/)
  await assert.rejects(context.execute(readArgs(serverB, profileB), { FAKE_ZENTAO_MODE: 'wrong-profile' }), /profile selection did not match/)
  assert.ok((await context.calls()).every(call => ['--version', 'profile', 'auth'].includes(call.command[0])))
  await context.checkCleanup()
})

test('rejects business writes and request, config, auth, format overrides before invoking CLI', async t => {
  const context = await setup(t)
  for (const command of [
    ['bug', 'delete', '7'], ['bug', 'resolve', '7'], ['login'], ['bug', '--config', '/other'],
    ['bug', '--options={"method":"DELETE"}'], ['bug', '--params', '{}'], ['bug', '--data={}'],
    ['bug', '--server=https://other.test'], ['bug', '--token=secret'], ['bug', '--format=raw'],
    ['my', 'bugs', '--fields', '--config=other'], ['project', 'list', '--page=-1'], ['bug', 'get', '7', 'create'],
    ['bug', 'get', '7', '--output=/tmp/x'], ['my', 'bugs', '--profile=other'], ['project', 'list', '--config=/tmp/x'],
    ['file', 'read', '21'], ['bug', '7'], ['bug', 'list', '--project=9', '--product=1'],
    ['bug', 'list', '--project=9', '--format=raw'], ['project', 'list', '--all', '--page=1'],
    ['my', 'bugs', '--browseType=assignedTo'], ['my', 'bugs', '--pick=id'], ['bug', 'get', '1e2'],
  ])
    await assert.rejects(context.execute(readArgs(serverA, profileA, command)))
  assert.deepEqual(await context.calls(), [])
  await context.checkCleanup()
})

test('rejects server credentials, queries, and fragments before invoking CLI', async t => {
  const context = await setup(t)
  for (const server of ['https://user:password@example.test', `${serverA}?token=x`, `${serverA}#part`, `${serverA}?`, 'ftp://example.test', ` ${serverA}`, 'https://a.example.test\\zentao'])
    await assert.rejects(context.execute(readArgs(server, profileA)), /HTTP\(S\)/)
  assert.deepEqual(await context.calls(), [])
})

test('sanitizes CLI failures and removes the temporary credential copy', async t => {
  const context = await setup(t)
  await assert.rejects(context.execute(readArgs(serverA, profileA), { FAKE_ZENTAO_MODE: 'fail' }), error => {
    const result = error as Error & { stdout: string, stderr: string }
    assert.match(result.stderr, /E2008/)
    assert.match(result.stderr, /Service unavailable \(503\)/)
    assert.ok(!`${result.stdout}${result.stderr}`.includes('imaginary-secret-token'))
    return true
  })
  await context.checkCleanup()
})

test('reports no saved login without using environment credentials', async t => {
  for (const login of ['empty', 'missing-token'] as const) {
    const context = await setup(t, login)
    await assert.rejects(context.execute(readArgs(serverA, profileA)), /No saved login|E1006.*No saved profile token/)
    await context.checkCleanup()
  }
})

test('reports an unavailable CLI clearly and leaves the source intact', async t => {
  const context = await setup(t)
  await assert.rejects(context.execute(['profiles'], { PATH: '/nonexistent/zentao-test-bin' }), /CLI is not installed/)
  await context.checkCleanup()
})

test('reports a missing source config without invoking CLI', async t => {
  const context = await setup(t)
  await assert.rejects(context.execute(['profiles', '--config', `${context.config}.missing`]), /configuration not found/)
  assert.deepEqual(await context.calls(), [])
})

test('rejects legacy CLI, invalid envelopes, wrong detail IDs and incomplete automatic pagination', async t => {
  const context = await setup(t)
  for (const [mode, pattern] of [
    ['old', /0\.9\.3/], ['legacy', /Invalid ZenTao CLI response/], ['bad-envelope', /Invalid ZenTao CLI response/], ['wrong-id', /detail ID/],
  ] as const)
    await assert.rejects(context.execute(readArgs(serverA, profileA), { FAKE_ZENTAO_MODE: mode }), pattern)
  await assert.rejects(context.execute(readArgs(serverA, profileA, ['bug', 'list', '--project=7', '--all']), { FAKE_ZENTAO_MODE: 'partial' }), /Incomplete/)
  await context.checkCleanup()
})

test('reads project and product candidates and details with explicit actions', async t => {
  const context = await setup(t)
  for (const resource of ['project', 'product']) {
    const list = await context.execute(readArgs(serverA, profileA, [resource, 'list', '--all', '--fields=id,name']))
    assert.equal(JSON.parse(list.stdout).data[0].id, 7)
    const detail = await context.execute(readArgs(serverA, profileA, [resource, 'get', '7']))
    assert.equal(JSON.parse(detail.stdout).data.id, 7)
  }
  await context.checkCleanup()
})

test('reads only a bound Bug image into a private file and never exposes the credential copy', async t => {
  const context = await setup(t)
  const root = join(context.directory, 'project')
  await mkdir(root)
  const binding = { schemaVersion: 2, server: serverA, project: { id: 7, name: 'Project' }, product: null }
  await writeFile(join(root, '.zentao'), JSON.stringify(binding))
  const run = (command: string[], mode = '') => context.execute(['run', '--root', root, '--profile', profileA, '--', ...command],
    { TMPDIR: context.directory, FAKE_ZENTAO_MODE: mode })
  const detail = await run(['bug', 'get', '7'])
  assert.deepEqual(JSON.parse(detail.stdout).meta.screenshotIds, [21, 30, 25, 26])
  const image = await run(['bug', 'screenshot', '7', '21'])
  const { path, fileId, bugId, bytes } = JSON.parse(image.stdout)
  assert.equal(fileId, 21)
  assert.equal(bugId, 7)
  assert.equal((await stat(dirname(path))).mode & 0o777, 0o700)
  assert.equal((await stat(path)).mode & 0o777, 0o600)
  const file = await readFile(path)
  assert.equal(bytes, file.length)
  assert.equal(file.subarray(1, 4).toString(), 'PNG')
  assert.ok(!image.stdout.includes('iVBOR'))
  await assert.rejects(run(['bug', 'screenshot', '7', '21'], 'html'), /image/)
  await context.checkCleanup()
})

test('blocks unbound, cross-project and unrelated file reads before downloading', async t => {
  const context = await setup(t)
  const root = join(context.directory, 'project')
  await mkdir(root)
  const binding = { schemaVersion: 2, server: serverA, project: { id: 7, name: 'Project' }, product: null }
  await writeFile(join(root, '.zentao'), JSON.stringify(binding))
  const screenshot = ['bug', 'screenshot', '7', '21']
  await assert.rejects(context.execute(readArgs(serverA, profileA, screenshot)), /--root/)
  const read = ['run', '--root', root, '--profile', profileA, '--']
  await assert.rejects(context.execute([...read, ...screenshot], { FAKE_ZENTAO_MODE: 'other-project' }), /scope/)
  await assert.rejects(context.execute([...read, ...screenshot], { FAKE_ZENTAO_MODE: 'wrong-id' }), /detail ID/)
  for (const id of ['22', '23', '24', '27', '31', '32', '999', 'https://other.example.test', '../21', '--output=x'])
    await assert.rejects(context.execute([...read, 'bug', 'screenshot', '7', id]), /screenshot|image/i)
  await assert.rejects(context.execute([...read, ...screenshot, '--output=other']))
  assert.ok((await context.calls()).every(call => call.command[0] !== 'file'))
  await context.checkCleanup()
})

test('permits a product match only when the Bug omits project ownership and the binding has that product', async t => {
  const context = await setup(t)
  const root = join(context.directory, 'project')
  await mkdir(root)
  const read = ['run', '--root', root, '--profile', profileA, '--', 'bug', 'screenshot', '7', '26']
  const env = { TMPDIR: context.directory, FAKE_ZENTAO_MODE: 'product-only' }
  const bind = (id: number | null) => writeFile(join(root, '.zentao'), JSON.stringify({
    schemaVersion: 2, server: serverA, project: { id: 7, name: 'Project' }, product: id && { id, name: 'Product' },
  }))
  await bind(null)
  await assert.rejects(context.execute(read, env), /scope/)
  await bind(5)
  await assert.rejects(context.execute(read, env), /scope/)
  await assert.rejects(context.execute(read, { ...env, FAKE_ZENTAO_MODE: 'saved' }), /scope/)
  await bind(6)
  await assert.rejects(context.execute(read, { ...env, FAKE_ZENTAO_MODE: 'other-project' }), /scope/)
  const attachment = await context.execute(read, env)
  assert.equal(JSON.parse(attachment.stdout).fileId, 26)
  await context.checkCleanup()
})

test('runs the command when the installed skill directory is a symbolic link', async t => {
  const context = await setup(t)
  const linked = join(context.directory, 'linked-skill')
  await symlink(dirname(dirname(helper)), linked, 'dir')
  const result = await context.execute(['profiles'], {}, join(linked, 'scripts', 'connection.mjs'))
  assert.ok(result.stdout, 'expected JSON from linked skill')
  assert.equal(JSON.parse(result.stdout).currentProfile, profileA)
  await context.checkCleanup()
})
