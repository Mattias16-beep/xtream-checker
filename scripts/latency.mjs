#!/usr/bin/env node
// Measures, from YOUR machine, how an Xtream server performs for you.
// Usage: npm run latency -- <server or full link> [more servers] [options]
// Requires Node >= 22.18 (it imports lib/xtream.ts directly).

import dns from "node:dns/promises"
import net from "node:net"
import { parseArgs } from "node:util"
import {
  accountState,
  buildPlayerApiUrl,
  classifyPlayerApiResponse,
  computeLatencyStats,
  daysLeft,
  normalizeServerUrl,
  parseXtreamUrl,
} from "../lib/xtream.ts"

const HELP = `
Usage: npm run latency -- <server> [server…] [options]

  <server>          http://host:port, host:port, or a full Xtream link (login is read from it)

Options:
  -n, --samples N   TCP round trips per server (default 10)
  -u, --user NAME   Xtream username (to check the login)
  -p, --pass PASS   Xtream password
  -s, --stream      Also download a live channel to measure real playback speed
                    (uses one of your connections while it runs)
  -t, --seconds N   Stream test duration (default 10)
  -h, --help        Show this help

Examples:
  npm run latency -- http://line.example.com:8080
  npm run latency -- "http://host:8080/get.php?username=U&password=P" --stream
`

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    samples: { type: "string", short: "n", default: "10" },
    user: { type: "string", short: "u" },
    pass: { type: "string", short: "p" },
    stream: { type: "boolean", short: "s", default: false },
    seconds: { type: "string", short: "t", default: "10" },
    help: { type: "boolean", short: "h", default: false },
  },
})

const tty = process.stdout.isTTY
const paint = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s))
const green = paint(32)
const yellow = paint(33)
const red = paint(31)
const dim = paint(2)
const bold = paint(1)
const tone = (ms) => (ms < 100 ? green : ms <= 300 ? yellow : red)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function tcpConnect(host, port, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const t0 = performance.now()
    const socket = net.connect({ host, port })
    const done = (value) => {
      socket.destroy()
      resolve(value)
    }
    socket.setTimeout(timeoutMs, () => done(null))
    socket.once("connect", () => done(performance.now() - t0))
    socket.once("error", () => done(null))
  })
}

async function timed(fn) {
  const t0 = performance.now()
  const value = await fn()
  return { value, ms: Math.round(performance.now() - t0) }
}

async function getJson(url, timeoutMs = 15000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
  return res.json()
}

/** Finds one live channel id: first categories, then the streams of the first non-empty one. */
async function findLiveStream(serverUrl, user, pass) {
  const cats = await getJson(buildPlayerApiUrl(serverUrl, user, pass, { action: "get_live_categories" }))
  for (const cat of (Array.isArray(cats) ? cats : []).slice(0, 5)) {
    const streams = await getJson(
      buildPlayerApiUrl(serverUrl, user, pass, { action: "get_live_streams", category_id: String(cat.category_id) })
    )
    if (Array.isArray(streams) && streams.length > 0) return streams[0]
  }
  return null
}

async function streamTest(serverUrl, user, pass, seconds) {
  const stream = await findLiveStream(serverUrl, user, pass)
  if (!stream) return { error: "no live channel found" }
  const url = `${serverUrl}/live/${encodeURIComponent(user)}/${encodeURIComponent(pass)}/${stream.stream_id}.ts`
  const controller = new AbortController()
  const t0 = performance.now()
  let res
  try {
    res = await fetch(url, { signal: controller.signal })
  } catch (e) {
    return { error: e.cause?.code ?? e.message }
  }
  const ttfb = Math.round(performance.now() - t0)
  if (!res.ok || !res.body) return { error: `HTTP ${res.status}` }

  const reader = res.body.getReader()
  let bytes = 0
  let lastData = performance.now()
  let stalls = 0
  const tStart = performance.now()
  const stop = setTimeout(() => controller.abort(), seconds * 1000)
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      const now = performance.now()
      if (now - lastData > 1000) stalls++
      lastData = now
      bytes += value.byteLength
    }
  } catch {
    // aborted at the end of the test
  } finally {
    clearTimeout(stop)
  }
  const elapsed = (performance.now() - tStart) / 1000
  return { name: stream.name, ttfb, mbps: (bytes * 8) / 1e6 / elapsed, mb: bytes / 1e6, elapsed, stalls }
}

async function testServer(input) {
  const fromLink = parseXtreamUrl(input)
  const serverUrl = fromLink?.serverUrl ?? normalizeServerUrl(input)
  if (!serverUrl) {
    console.log(red(`✗ ${input}: not a valid server`))
    return
  }
  const user = opts.user ?? fromLink?.username
  const pass = opts.pass ?? fromLink?.password
  const url = new URL(serverUrl)
  const port = Number(url.port || (url.protocol === "https:" ? 443 : 80))
  console.log(`\n${bold(serverUrl)}`)

  // DNS
  let ip = url.hostname
  if (!net.isIP(ip)) {
    try {
      const { value, ms } = await timed(() => dns.lookup(url.hostname))
      ip = value.address
      console.log(`  DNS        ${ip} ${dim(`(${ms} ms)`)}`)
    } catch (e) {
      console.log(red(`  DNS        failed: ${e.code ?? e.message}`))
      return
    }
  }

  // TCP round trips (a TCP handshake is one network round trip: the closest thing to a ping)
  const samples = Math.max(1, Number(opts.samples) || 10)
  const values = []
  for (let i = 0; i < samples; i++) {
    const ms = await tcpConnect(ip, port)
    if (ms !== null) values.push(ms)
    if (i < samples - 1) await sleep(150)
  }
  const stats = computeLatencyStats(values, samples)
  if (!stats) {
    console.log(red(`  TCP        no answer on port ${port} (${samples} tries)`))
    return
  }
  const lossPct = Math.round(stats.loss * 100)
  console.log(
    `  Latency    ${tone(stats.median)(`${stats.median} ms`)} median  ` +
      dim(`best ${stats.min} · worst ${stats.max} · jitter ${stats.jitter} ms · `) +
      (lossPct ? red(`${lossPct}% lost`) : dim("0% lost"))
  )

  if (!user || !pass) {
    console.log(dim("  (add --user and --pass, or paste a full link, to check the login and stream speed)"))
    return
  }

  // Login check
  try {
    const t0 = performance.now()
    const res = await fetch(buildPlayerApiUrl(serverUrl, user, pass), { signal: AbortSignal.timeout(10000) })
    const body = await res.text()
    const ms = Math.round(performance.now() - t0)
    const c = classifyPlayerApiResponse(res.status, body)
    if (c.status === "valid") {
      const state = accountState(c.userInfo)
      const left = daysLeft(c.userInfo.exp_date)
      const exp = left === null ? "no expiry" : left < 0 ? `expired ${-left} days ago` : `${left} days left`
      const paintState = state === "active" ? green : red
      console.log(
        `  Login      ${paintState(state)}, ${exp}, ${c.userInfo.active_cons ?? 0}/${c.userInfo.max_connections ?? "?"} connections ${dim(`(API ${ms} ms)`)}`
      )
    } else {
      console.log(`  Login      ${yellow(c.errorMessage ?? c.status)} ${dim(`(${ms} ms)`)}`)
      return
    }
  } catch (e) {
    console.log(red(`  Login      failed: ${e.cause?.code ?? e.message}`))
    return
  }

  if (!opts.stream) return
  const seconds = Math.max(3, Number(opts.seconds) || 10)
  process.stdout.write(dim(`  Stream     downloading a live channel for ${seconds} s…`))
  const s = await streamTest(serverUrl, user, pass, seconds)
  if (tty) process.stdout.write("\r\x1b[K")
  else process.stdout.write("\n")
  if (s.error) {
    console.log(red(`  Stream     failed: ${s.error}`))
    return
  }
  console.log(
    `  Stream     ${s.mbps.toFixed(1)} Mbit/s, first byte after ${s.ttfb} ms, ` +
      `${s.stalls ? red(`${s.stalls} pauses > 1 s`) : green("no pauses")} ${dim(`(“${s.name}”, ${s.mb.toFixed(1)} MB)`)}`
  )
  console.log(dim("             A live channel is sent at its own bitrate: what matters is \"no pauses\", not the highest Mbit/s."))
}

if (opts.help || positionals.length === 0) {
  console.log(HELP)
  process.exit(positionals.length === 0 && !opts.help ? 1 : 0)
}

for (const target of positionals) {
  await testServer(target)
}
console.log()
