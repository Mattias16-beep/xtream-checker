import { test } from "node:test"
import assert from "node:assert/strict"
import {
  JsonArrayCounter,
  accountState,
  buildM3uUrl,
  buildPlayerApiUrl,
  classifyPlayerApiResponse,
  computeLatencyStats,
  daysLeft,
  isMixedContentBlocked,
  normalizeServerUrl,
  parseXtreamUrl,
} from "../lib/xtream.ts"

test("normalizeServerUrl", () => {
  assert.equal(normalizeServerUrl("domain.com:8080"), "http://domain.com:8080")
  assert.equal(normalizeServerUrl(" http://domain.com:8080/ "), "http://domain.com:8080")
  assert.equal(normalizeServerUrl("https://d.com/get.php?x=1"), "https://d.com")
  assert.equal(normalizeServerUrl("1.2.3.4:25461"), "http://1.2.3.4:25461")
  assert.equal(normalizeServerUrl("ftp://d.com"), null)
  assert.equal(normalizeServerUrl(""), null)
  assert.equal(normalizeServerUrl("http://"), null)
})

test("credentials with special characters are encoded", () => {
  const url = buildPlayerApiUrl("http://d.com:8080", "a b", "p&ss#1+%")
  const parsed = new URL(url)
  assert.equal(parsed.pathname, "/player_api.php")
  assert.equal(parsed.searchParams.get("username"), "a b")
  assert.equal(parsed.searchParams.get("password"), "p&ss#1+%")
  const m3u = new URL(buildM3uUrl({ serverUrl: "http://d.com", username: "u", password: "p&x" }))
  assert.equal(m3u.searchParams.get("password"), "p&x")
  assert.equal(m3u.searchParams.get("type"), "m3u_plus")
})

test("parseXtreamUrl", () => {
  assert.deepEqual(parseXtreamUrl("http://h.com:8080/get.php?username=U&password=P&type=m3u"), {
    serverUrl: "http://h.com:8080",
    username: "U",
    password: "P",
  })
  assert.deepEqual(parseXtreamUrl("h.com/player_api.php?username=U&password=p%26x"), {
    serverUrl: "http://h.com",
    username: "U",
    password: "p&x",
  })
  assert.deepEqual(parseXtreamUrl("http://h.com:80/live/U/P/123.ts"), {
    serverUrl: "http://h.com", // default port 80 is dropped by URL
    username: "U",
    password: "P",
  })
  assert.equal(parseXtreamUrl("http://h.com:8080"), null)
  assert.equal(parseXtreamUrl("not a url at all"), null)
})

test("classify: valid, numeric or string auth", () => {
  const body = JSON.stringify({ user_info: { auth: "1", status: "Active", password: "secret" }, server_info: {} })
  const c = classifyPlayerApiResponse(200, body)
  assert.equal(c.status, "valid")
  assert.equal((c.userInfo as unknown as Record<string, unknown>).password, undefined, "password is stripped")
  assert.equal(classifyPlayerApiResponse(200, '{"user_info":{"auth":1}}').status, "valid")
})

test("classify: wrong credentials", () => {
  assert.equal(classifyPlayerApiResponse(200, '{"user_info":{"auth":0}}').status, "invalid_credentials")
  assert.equal(classifyPlayerApiResponse(200, '{"user_info":{"auth":"0"}}').status, "invalid_credentials")
  assert.equal(classifyPlayerApiResponse(401, "").status, "invalid_credentials")
})

test("classify: server online but odd answer is not 'unreachable'", () => {
  assert.equal(classifyPlayerApiResponse(403, "<html>Forbidden</html>").status, "bad_response")
  assert.equal(classifyPlayerApiResponse(502, "Bad gateway").status, "bad_response")
  const html = classifyPlayerApiResponse(200, "<html><body>Welcome to nginx</body></html>")
  assert.equal(html.status, "bad_response")
  assert.match(html.errorMessage ?? "", /Welcome to nginx/)
  assert.equal(classifyPlayerApiResponse(200, "[]").status, "bad_response")
})

test("accountState and daysLeft", () => {
  const now = Date.UTC(2026, 0, 1)
  const future = String(now / 1000 + 10 * 86400)
  const past = String(now / 1000 - 86400)
  assert.equal(accountState({ auth: 1, status: "Active", exp_date: future }, now), "active")
  assert.equal(accountState({ auth: 1, status: "Active", exp_date: past }, now), "expired")
  assert.equal(accountState({ auth: 1, status: "Banned" }, now), "banned")
  assert.equal(accountState({ auth: 1, status: "Active", exp_date: null }, now), "active")
  assert.equal(daysLeft(future, now), 10)
  assert.equal(daysLeft(null, now), null)
  assert.equal(daysLeft("0", now), null)
})

test("computeLatencyStats", () => {
  const s = computeLatencyStats([40, 50, 45, 100], 5)
  assert.ok(s)
  assert.equal(s.median, 48)
  assert.equal(s.min, 40)
  assert.equal(s.max, 100)
  assert.equal(s.jitter, Math.round((10 + 5 + 55) / 3))
  assert.equal(s.loss, 0.2)
  assert.equal(computeLatencyStats([], 3), null)
})

test("isMixedContentBlocked", () => {
  assert.equal(isMixedContentBlocked("https:", "http://d.com:8080/"), true)
  assert.equal(isMixedContentBlocked("https:", "https://d.com/"), false)
  assert.equal(isMixedContentBlocked("http:", "http://d.com/"), false)
  assert.equal(isMixedContentBlocked("https:", "http://localhost:8080/"), false)
})

test("JsonArrayCounter counts top-level items across chunks", () => {
  const data = JSON.stringify([
    { name: 'a "quoted", [bracket]', tags: [1, 2, { x: "}" }] },
    { name: "b\\", n: null },
    3,
    "str,with,commas",
  ])
  for (const size of [1, 3, 7, data.length]) {
    const c = new JsonArrayCounter()
    for (let i = 0; i < data.length; i += size) c.feed(data.slice(i, i + size))
    assert.equal(c.count, 4, `chunk size ${size}`)
    assert.equal(c.isArray, true)
  }
  const empty = new JsonArrayCounter()
  empty.feed(" [ ] ")
  assert.equal(empty.count, 0)
  const obj = new JsonArrayCounter()
  obj.feed('{"user_info":{"auth":0}}')
  assert.equal(obj.isArray, false)
})
