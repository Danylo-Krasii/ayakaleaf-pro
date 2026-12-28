import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const { APP_URL, APP_EMAIL, APP_PASSWORD, APP_PROJECT, SCREENSHOT } = process.env
assert(
  APP_URL && APP_EMAIL && APP_PASSWORD && APP_PROJECT,
  'Set APP_URL, APP_EMAIL, APP_PASSWORD and APP_PROJECT (the ID of a linked test project)'
)

const PORT = 9378
const profile = mkdtempSync(join(tmpdir(), 'khpi-check-'))
const chrome = spawn(
  process.env.CHROME || 'google-chrome',
  ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--window-size=1500,850', '--no-first-run', 'about:blank'],
  { stdio: 'ignore' }
)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function until(what, probe, seconds = 30) {
  const end = Date.now() + seconds * 1000
  while (Date.now() < end) {
    const value = await Promise.resolve().then(probe).catch(() => null)
    if (value) return value
    await sleep(250)
  }
  throw new Error(`Timeout: ${what}`)
}

try {
  const target = await until('Chrome starts', async () => {
    const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
    return targets.find(({ type }) => type === 'page')
  })
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise(resolve => (socket.onopen = resolve))
  const waiting = new Map()
  let lastId = 0
  socket.onmessage = ({ data }) => {
    const { id, result } = JSON.parse(data)
    waiting.get(id)?.(result)
    waiting.delete(id)
  }
  const send = (method, params = {}) =>
    new Promise(resolve => {
      waiting.set(++lastId, resolve)
      socket.send(JSON.stringify({ id: lastId, method, params }))
    })
  const run = async expression => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description)
    return result.value
  }
  const open = path => send('Page.navigate', { url: APP_URL + path })
  const key = async (name, code) => {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await send('Input.dispatchKeyEvent', { type, key: name, code: name, windowsVirtualKeyCode: code, modifiers: 2 })
    }
  }

  await open('/login')
  await until('the login page', () => run(`!!document.querySelector('meta[name="ol-csrfToken"]')`))
  await sleep(8000)
  const login = await run(`fetch('/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Csrf-Token': document.querySelector('meta[name="ol-csrfToken"]').content },
    body: JSON.stringify(${JSON.stringify({ email: APP_EMAIL, password: APP_PASSWORD })}),
  }).then(response => response.status)`)
  assert.equal(login, 200, 'login')

  await open(`/project/${APP_PROJECT}`)
  await until('the editor and the sync button', () =>
    run(`document.querySelectorAll('.cm-line').length > 1 && !!document.querySelector('[data-github-sync]')`)
  )
  const logo = await run(`getComputedStyle(document.querySelector('.toolbar-ol-logo')).backgroundImage`)
  assert.match(logo, /overleaf-o/, 'logo')
  console.log('ok: login, editor, button, logo')

  const lastSyncCommit = () =>
    run(`fetch('/project/${APP_PROJECT}/github-auto-sync').then(response => response.json()).then(state => state.lastSyncCommit)`)
  const sync = async () => {
    await sleep(3000)
    await run(`document.querySelector('[data-github-sync]').click()`)
    await until('the sync ends', () => run(`!!document.querySelector('[data-github-sync="synced"]')`), 60)
    return await lastSyncCommit()
  }

  const start = await sync()
  await run(`document.querySelector('.cm-content').focus()`)
  await key('End', 35)
  await send('Input.insertText', { text: `\n% khpi-check ${new Date().toISOString()}` })
  const withLine = await sync()
  assert.notEqual(withLine, start, 'the edit reaches GitHub')
  console.log(`ok: the edit is on GitHub, commit ${withLine}`)

  if (SCREENSHOT) {
    const { data } = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(SCREENSHOT, Buffer.from(data, 'base64'))
  }

  await key('z', 90)
  const without = await sync()
  assert.notEqual(without, withLine, 'the undo reaches GitHub')
  console.log(`ok: the edit is removed again, commit ${without}`)
  console.log('PASS')
  socket.close()
} finally {
  chrome.kill()
  await new Promise(resolve => chrome.once('exit', resolve))
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
}
