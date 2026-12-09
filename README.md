# Airport Investment Agent

An AI agent that helps investors find US airports where modernization will pay off. See [DESIGN.md](DESIGN.md).

## Setup

Requires Node.js 22.12 or newer.

```bash
npm install
```

## Data build

```bash
npm run data:build
```

Builds the local DuckDB file `data/airports.duckdb` from the snapshots in `data/snapshots` in about a second, with no network. `npm start` does this by itself when the file is missing.

**Why snapshots:** the data comes from public BTS and OurAirports files (no account or key), but the BTS bulk files are large and slow: DB1C alone is about 2 GB per month, and on build day bts.gov sometimes served 70 KB/s. So the monthly summaries (about 3 MB in all) are committed, each with a JSON file naming its source, months and build date. The historical data is frozen at that date; FAA NAS Status and IEM weather are still fetched live per question. In production a scheduled job (e.g. Airflow) would refresh monthly into a warehouse, with paid live APIs for fresher data (see DESIGN.md section 7).

To download everything again from the sources and save new snapshots (hours, mostly DB1C):

```bash
npm run data:refresh
```

The pipeline lives in `pipeline/`, apart from the server (`src/`): it only writes `data/airports.duckdb` and `data/snapshots`, and the server only reads the database. Neither imports code from the other.

About `data:refresh`:
- **Size:** about 23 GB for DB1C and 400 MB for the rest. Raw files go to `data/raw` and are deleted as soon as each month is summarized. A cut-off DB1C download continues where it stopped.
- **Incremental:** months already in the database are skipped, and months that fall out of the rolling window are dropped.
- **One source only:** `npm run data:refresh -- ontime` (names: `ourairports`, `t100_airport`, `t100_segment`, `ontime`, `db1c`).
- **T-100 Segment fallback:** if the BTS download form is down, the month is taken from the snapshot and the console says "using snapshot from <date>".
- **Period:** every table ends at the latest month published in the BTS T-100 airport API, so all sources cover the same 12 months.

| Table | Source | Months kept |
|---|---|---|
| `t100_airport_monthly` | BTS T-100 airport level (Socrata API) | 48 (for 3-year growth) |
| `t100_route_monthly` | BTS T-100 Segment (download form) | 12 |
| `db1c_od_monthly` | BTS DB1C Market (monthly zip), O&D passengers per airport pair (sample ×2.5) | 12 (from July 2025 only) |
| `ontime_monthly` | BTS On-Time (monthly zip) | 12 |
| `airports`, `runways` | OurAirports CSV, US airports with an IATA code | current |
| `build_log` | which source and month was loaded | |

The view `airport_profile` has one row per in-scope airport (at least 10,000 passengers boarding a year) with the last 12 months of metrics and their percentile among all in-scope airports.

Query the database:

```bash
npm run data:query -- "SELECT airport_code, load_factor, pct_load_factor FROM airport_profile ORDER BY passengers_12m DESC LIMIT 10"
```

## Server

```bash
cp .env.example .env   # then set ANTHROPIC_API_KEY or OPENAI_API_KEY
npm start
```

- **LLM:** Anthropic or OpenAI, picked in `.env`. With both keys set, Anthropic is used unless `LLM_PROVIDER=openai`. `LLM_MODEL` overrides the default model. Without any key the server stops at startup with a clear message.
- **Database:** the server reads `DUCKDB_PATH` (default `data/airports.duckdb`, built by `npm run data:build`) in read-only mode. To rebuild the data while the server runs, copy `data/airports.duckdb` (and its `.wal` file) to `data/dev.duckdb` and set `DUCKDB_PATH=data/dev.duckdb`.
- **Port:** `PORT` in `.env` (default 3000). If 3000 is busy, change it; the UI link and the curl example below then use that port.
- **Weather cache:** IFR shares from IEM ASOS are downloaded on first use and cached in `CACHE_DB_PATH` (default `data/cache.duckdb`).

## Chat UI

`npm start` also builds the chat UI (React + Vite, in `web/`) and serves it from the same server: open http://localhost:3000.

- **Answers** are rendered as markdown (tables included). The tools the agent called stay in the `toolCalls` field of the reply but are not shown in the UI.
- **Hebrew / RTL:** the input and the messages pick their direction from the text, so Hebrew questions work as they are.
- **Voice input:** the 🎤 button uses the browser's Web Speech API (Chrome, Edge, Safari; not Firefox). Pick EN or עב for the spoken language; the recognized text goes into the input box to edit before sending.
- **New chat** starts a new conversation (a new `sessionId`).
- **UI development:** `npm run web:dev` serves the UI with hot reload on http://localhost:5173 and forwards `/chat` to the server on port 3000 (run `npm start` too).

Ask a question from the command line:

```bash
curl -s localhost:3000/chat -H 'content-type: application/json' -d '{"message": "Which New England airports most need expansion?"}'
```

The reply has `sessionId`, `answer` and `toolCalls`. Send the same `sessionId` with the next message to continue the conversation (history is kept in memory and lost on restart).

Tests (formulas, IFR, provider choice, SQL allowlist):

```bash
npm test
```
