<div align="center">

Try the app live:

**https://xtream-checker-lac.vercel.app/**

</div>

# Xtream Checker

Check that an Xtream Codes IPTV account works, and measure how fast its server answers you. Built with Claude.

## Features

**Check**
- One server, several servers (same login tried on each), or paste a full link (M3U, `player_api` or `/live/user/pass/id.ts`)
- Clear verdicts: account active / login works but expired, banned or disabled / wrong login / server online but odd answer (HTTP 403, HTML page…) / server unreachable (timeout, DNS, connection refused)
- Subscription details: expiry with days left, connections in use, trial, formats, server time zone
- Server: IP, location, hosting provider, network (ASN); IP-only servers are supported
- Catalog counts (live channels, movies, series and their categories), streamed so huge catalogs don't run out of memory
- M3U and EPG (XMLTV) links ready to copy
- Several servers: progress, filters, "fastest first" sort, CSV export, copy every working M3U link

**Latency**
- Measured from your browser: one warm-up request, then several round trips; shows median, best, worst, jitter and loss
- Compare up to 20 servers, domains or IPs at once

**Recent checks**
- Last 30 checks kept in this browser; one click re-runs a check

### About browser latency

The live app is served over HTTPS. Browsers refuse to contact an `http://` server from an HTTPS page (mixed content), and most Xtream servers are `http://`. In that case the app says so and gives you the command below. It works when you run the app locally (`npm run dev`, http://localhost:3000).

## Latency from your computer (CLI)

Requires Node 22.18 or newer.

```bash
npm run latency -- http://line.example.com:8080
npm run latency -- "http://host:8080/get.php?username=U&password=P" --stream
npm run latency -- --help
```

It measures TCP round trips (the closest thing to a ping), jitter and loss, checks the login, and with `--stream` downloads a live channel for 10 s to show the throughput and any pause. The stream test uses one of your account's connections while it runs.

## Privacy

Username and password are kept in your browser's localStorage so you don't retype them. The history stores no password. The API routes only relay the request to your IPTV server; the password is removed from the server's answer before it reaches the page.

## Rate limiting

60 requests / minute / IP on `/api/*`, kept in memory by `proxy.ts`. On Vercel each instance has its own counter, so this only stops bursts. Bulk checks wait and retry when they hit it.

## Development

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # unit tests (node --test)
npm run lint
npm run build
```

Stack: Next.js 16 · TypeScript · Tailwind CSS 4 · shadcn/ui (Base UI) · Vercel. Geolocation by ip-api.com (free tier, 45 requests/min).
