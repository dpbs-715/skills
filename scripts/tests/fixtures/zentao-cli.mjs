#!/usr/bin/env node
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import console from 'node:console'
import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import process from 'node:process'

const args = process.argv.slice(2)
const mode = process.env.FAKE_ZENTAO_MODE
assert.equal(args[0], '--config')
const path = args[1]
assert.equal(statSync(path).mode & 0o777, 0o600)
assert.equal(statSync(dirname(path)).mode & 0o777, 0o700)
assert.deepEqual(Object.keys(process.env).filter(key => key.startsWith('ZENTAO_')), [])
const config = JSON.parse(readFileSync(path, 'utf8'))
const start = args.findIndex(arg => ['profile', 'auth', 'version', 'my', 'bug', 'product', 'project', 'file'].includes(arg))
const command = args.slice(start)
const key = args[args.indexOf('--profile') + 1]
const current = config.profiles.find(profile => profile.key === key)
appendFileSync(process.env.FAKE_ZENTAO_LOG, `${JSON.stringify({ path, command, key })}\n`)

function fail(code, message) {
  console.error(JSON.stringify({ ok: false, error: {
    code, message, details: { headers: { authorization: 'Bearer imaginary-secret-token' } },
  } }))
  process.exit(1)
}

if (args.includes('--machine-readable')) fail('2009', "unknown option '--machine-readable'")
if (args.includes('--version')) {
  console.log(mode === 'old' ? '0.3.0' : '0.9.3')
  process.exit(0)
}
assert.ok(args.includes('--format=json'))
assert.ok(args.includes('--no-input'))
assert.equal(args[args.indexOf('--timeout') + 1], '10000')
if (mode === 'fail') fail('2008', 'Service unavailable (503); token: imaginary-secret-token')
function result(data, meta = {}) {
  console.log(JSON.stringify({ ok: true, data, meta }))
}

if (command[0] === 'profile') {
  assert.deepEqual(command, ['profile', 'list'])
  const profiles = config.profiles.map(profile => ({ ...profile, current: profile.key === config.currentProfile }))
  if (mode === 'legacy') console.log(JSON.stringify({ currentProfile: config.currentProfile, profiles }))
  else result(profiles)
}
else if (command[0] === 'version') result({ cli: '0.9.3', sdk: '0.9.16', runtime: 'Node 24' })
else {
  assert.ok(current)
  if (!current.token) fail('1006', 'No saved profile token')
  const { server, account } = current
  if (command[0] === 'auth') {
    assert.deepEqual(command, ['auth', 'status'])
    result({ source: 'profile', server: mode === 'wrong-profile' ? config.profiles[0].server : server, account, verified: false })
  }
  else if (command.at(-1) === '--help') console.log(`Help for ${command.slice(0, -1).join(' ')}`)
  else if (command[0] === 'file') {
    assert.equal(command[1], 'read')
    assert.match(command[2], /^\d+$/)
    assert.equal(command.length, 3)
    result(mode === 'html' ? Buffer.from('<html>login</html>').toString('base64') : 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')
  }
  else if (command[1] === 'get') {
    assert.ok(args.includes('--view=full'))
    const id = mode === 'wrong-id' ? 77 : Number(command[2])
    if (mode === 'bad-envelope') console.log(JSON.stringify({ ok: false, data: { id } }))
    else result({
      id, server, account,
      ...(command[0] === 'bug' && {
        project: mode === 'other-project' ? 17 : mode === 'product-only' ? '0' : { id: '7' },
        product: 6,
        steps: [
          '<img src="/zentao/file-read-21.png"><img src="{21.png}">',
          '<img src="https://a.example.test/zentao/file-read-30.webp">',
          '<img data-src="/zentao/file-read-31.png"><img src="/zentao/file-read-32.svg">',
          '<img src="https://other.example.test/zentao/file-read-22.png">',
          '<img src="/other/file-read-23.png"><img src="file:///tmp/file-read-24.jpg">',
          '<img src="/zentao/index.php?m=file&amp;f=read&amp;fileID=25">',
        ].join(''),
        files: { 26: { id: '26', extension: 'jpg' }, 27: { id: 27, extension: 'docx' } },
      }),
    })
  }
  else {
    assert.ok(command[1] === 'list' || command.join(' ').startsWith('my bugs'))
    const all = command.includes('--all')
    result([{ id: 7, server, account }], {
      total: 1, fetched: 1, returned: 1, hasMore: mode === 'partial', truncated: false, processingScope: all ? 'all' : 'page',
    })
  }
}
config.lastUsedTime = 'changed only in temporary copy'
writeFileSync(path, JSON.stringify(config), { mode: 0o600 })
