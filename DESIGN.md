# Airport Investment Agent: Design

An AI agent that helps investors find US airports where modernization will pay off, based on growth and capacity pressure. It ranks and compares airports, explains its reasoning, and answers follow-ups. All data comes from public sources that need no account. The historical BTS and OurAirports summaries ship as snapshots in the repo, so setup takes seconds; `npm run data:refresh` rebuilds them from the sources. FAA NAS Status and IEM weather are fetched live per question (see section 7).

**Scope (24h build):** four BTS datasets, OurAirports, FAA NAS Status, IEM ASOS weather archive. Other sources are added gradually.

## System flow

**Data build** (`npm run data:refresh` downloads and saves snapshots; `npm run data:build` loads the snapshots):

![data-build](docs/data-build.png)

Source: [docs/data-build.mmd](docs/data-build.mmd)

**Request flow:**

![request-flow](docs/request-flow.png)

Source: [docs/request-flow.mmd](docs/request-flow.mmd)

## 1. Evaluation: Need and Feasibility

Each airport is judged on two separate questions. Need is a weighted score; Feasibility is a level of evidence.

**Reasons:** with every score and level, the code returns a structured reasons list: which rule fired, which signals were present or missing (with values), and the top metric contributions to the Need score. The LLM explains only from these reasons and never invents its own.

### 1a. Expansion Need: do demand and congestion justify more capacity?

A weighted score. Each metric is a percentile rank against all in-scope US airports, then weighted. The question only filters which airports are shown, not the ranking base.

| Metric | Weight | Definition | Source |
|---|---|---|---|
| Passenger growth | 30% | 3-year CAGR of passengers (rate of demand growth) | BTS T-100 |
| Absolute passenger growth | 20% | Passengers added over 3 years (scale of growth) | BTS T-100 |
| Load factor | 20% | Passengers ÷ seats. Above 85% = capacity pressure | BTS T-100 |
| NAS delay rate | 15% | Flights arriving ≥15 min late with NAS delay > 0 ÷ all flights | BTS On-Time |
| Excess taxi-out | 15% | Avg taxi-out minus the airport's own 10th-percentile taxi-out (congestion on the ground) | BTS On-Time |

Excess taxi-out = Avg(TaxiOut) − P10(TaxiOut), per airport; P10 approximates unimpeded taxi time. Computed from per-flight On-Time records; noisy at airports with few flights.

CAGR rewards fast-growing small airports and absolute growth rewards large ones, so together they balance airport size without a size threshold.

**Missing data:** a metric without data is dropped and the other weights are scaled up. With 3-4 of the 5 metrics the score is shown as partial (e.g. "82 (partial: 3 of 5 metrics)"); under 3 it is "Insufficient data". The minimum of 3 is our choice, not a research threshold.

Supporting evidence, not scored: supply-growth potential (section 3).

Scope limit we chose: airports with at least 10,000 enplanements a year (the FAA "primary airport" level), so growth % isn't driven by tiny bases. Smaller commercial airports exist but are out of scope.

### 1b. Expansion Feasibility Evidence: is there evidence that expanding would allow more activity?

Our data can be consistent with a capacity limit, but cannot prove one. So this is a level of evidence, not a verdict:

- **High:** direct evidence of an infrastructure constraint that expansion could solve.
- **Medium:** several indirect indicators support the hypothesis.
- **Low:** a known constraint the proposed expansion won't solve.
- **Unknown:** not enough data. The agent is never forced into a decision without a basis.

With our current sources most airports will be Medium or Unknown, and that is acceptable. Direct evidence (High) would come from FAA capacity studies or airport master plans, which we don't ingest.

Signals (each is "consistent with", never proof):

| Signal | Consistent with | Caveat | Source |
|---|---|---|---|
| High excess taxi-out | Congestion on the airfield | Could also be ATC departure limits | BTS On-Time |
| High NAS delays, normal taxi-out | Constraint off the airfield (airspace, ATC) | Could also be arrival limits | BTS On-Time |
| High load factor | Demand pressing on supply | Airline choice, not only airport capacity | BTS T-100 |
| High IFR share + high NAS delays | Weather-driven capacity loss: terminal or gate expansion unlikely to help, runway or approach upgrades might | Correlation, not proof | IEM ASOS, BTS On-Time |
| Low IFR share + high NAS delays | Volume-driven congestion | Could still be airspace or ATC | IEM ASOS, BTS On-Time |
| Runway count, length, spacing | Context on infrastructure | Cannot determine capacity on its own | OurAirports |

IFR share = % of hours in the base year with visibility < 3 mi or ceiling < 1,000 ft (assumption, standard IFR thresholds). Not part of the Need score.

Rules, computed in code (not by the LLM):

- **High:** not assigned from our sources (needs direct evidence, see above).
- **Medium:** several indirect signals converge (high load factor + high NAS delays + high excess taxi-out). They show operational pressure, not that expansion helps (e.g. gates don't fix an airspace limit).
- **Low:** a known constraint the expansion won't solve, noted as context (e.g. SNA's noise rule).
- **Unknown:** too few flights, missing data, or too few signals.

No congestion means low Need, not low Feasibility. The two are kept separate.

Excess taxi-out appears in both parts: in Need as pressure, here as evidence of where the congestion may sit.

Qualitative only (no public data): land available for expansion, noise rules, regulation, cost.

**Left out / possible additions:** peak-hour saturation (no official hourly capacity, only an approximation), fares, airline concentration, official runway capacity, terminal and gate data, airport finances.

## 2. Question-specific metrics (not in the evaluation)

| Metric | Definition | Example question |
|---|---|---|
| Congestion Index | See below | LAX vs SNA |
| Long-haul share | Flights over 3,000 mi ÷ all flights | Anchorage |
| Connecting Traffic Dependency | 1 − DB1C trips starting at the airport ÷ T-100 Segment domestic boardings, same months | How much of ORD's traffic only connects there? |
| Supply-growth potential | Missing Routes and Seat Capacity Gap, shown separately (section 3) | SFO |

**Congestion Index** (weights are initial assumptions, not calibrated):

| Component | Weight | Definition |
|---|---|---|
| Delayed flight rate | 40% | Arrivals ≥15 min late ÷ all flights |
| Average positive delay | 30% | Mean delay minutes, delayed flights only |
| Cancellation rate | 30% | Cancelled ÷ scheduled flights |

Each component is a percentile rank against all in-scope US airports, not only those in the question (with two airports, min-max gives only 0 and 1).

**Connecting Traffic Dependency** (supporting evidence, never in Need or Feasibility): everyone boarding at an airport either starts the trip there or is connecting. If a nonstop MKE–SFO opens, the passengers who used to connect at ORD skip it: MKE barely changes, ORD loses them. An airport where most passengers only connect grows with airline network decisions, not local demand, so its growth is less stable.
- Data: DB1C trips starting at the airport (40% sample ×2.5) and T-100 Segment domestic boardings (US to US), over the same DB1C months, in code and in the view alike.
- Levels are our assumptions, not research thresholds: 50%+ high, 25–50% medium, under 25% low.
- Shown by `get_airport_metrics` (group `connections`) and next to each airport in `rank_airports`, with its reasons; the answer mentions it in the AI interpretation when it is high.
- Caveat: under 1 million passengers a year the share may read too high, since DB1C is a sample and sees few local trips there. Only the DB1C months we have are used, for both sides.

## 3. Supply-growth potential (unmet demand proxy) and its "why"

BTS only shows passengers who flew, so this is a proxy, not measured unmet demand. Two separate metrics (different units, never added):

- **Missing Routes (passengers):** DB1C O&D passengers (40% sample scaled ×2.5, last 12 months) between two airports with no nonstop in T-100. A signal, not a measure of nonstop demand: connecting passengers do not all want a nonstop. A route is flagged only above a level that could fill a daily flight (assumption: ~100 passengers a day each way). The snapshot leaves out airport pairs under 10 sampled passengers a month, far below that level.
- **Seat Capacity Gap (seats):** max(0, passengers ÷ 0.85 − seats), per route per month (e.g. 950 ÷ 0.85 − 1,000 ≈ 118; spare seats give 0, never a negative gap). Monthly, so annual averages don't hide seasonal peaks. Flights = seats ÷ average seats per flight. Estimates missing capacity, not turned-away passengers.

**Why:** the agent checks each cause and reports only those the data supports.

| Cause | Signal | Source |
|---|---|---|
| Airfield capacity | High NAS delay share (current ground delay programs as live context only) | BTS On-Time, FAA NAS Status |
| Weather | Weather delay codes (extreme weather only) and % of hours in IFR conditions (fog and low ceilings fall under NAS, so IEM separates them) | BTS On-Time, IEM ASOS |
| Runway layout | Runway count, length, spacing | OurAirports |
| Airline supply | Seats flat while demand grows | T-100, DB1C |

## 4. Sources

**Used (public, no account):**

| Source | Data | Cannot |
|---|---|---|
| BTS T-100 Segment | Passengers, seats, flights, distance per route | Connections, true O&D |
| BTS DB1C | Monthly 40% ticket sample, true O&D incl. connections (from July 2025) | International (public files domestic only), demand that never booked |
| BTS On-Time | Delays, cancellations, cause codes, scheduled hour | Small carriers (only large airlines report) |
| FAA NAS Status | Current ground delay programs and ground stops (live context only) | History or frequency of programs |
| OurAirports | Location, state, runways | Terminal, gates, finances |
| IEM ASOS archive (keyless) | Historical hourly METAR per airport: visibility, ceiling | Cause of a specific delay |

Access method per source: section 7.

**Freshness (limitation):** BTS publishes with a lag of 3-4 months. All our BTS tables cover September 2025 to August 2026 (T-100 airport also keeps 4 years for growth). No free keyless API gives newer passengers, seats or O&D; the free live sources (FAA NAS Status) give delays only. Every answer states the data's "as of" month.

**Not used (need an account, or commercial):**

| Source | What it would add |
|---|---|
| OAG, Cirium, Sabre, MIDT | Booking-level O&D incl. international |
| IATA slot data | Rejected slot requests, a direct measure of unmet demand (confidential) |
| Flight search and card data | Demand that never became a booking |
| FAA ASPM | Official runway capacity (needs registration) |
| OpenSky, Amadeus | Live traffic, route search (need an account or key) |

## 5. Measured vs inferred

- **Measured:** passengers, seats, load factor, delays, runways, long-haul share.
- **Estimated:** supply-growth potential (Missing Routes, Seat Capacity Gap). A proxy, not measured unmet demand. Assumptions are stated.
- **Inferred:** capacity limits, from NAS delays. Whether congestion is local to the airfield, from excess taxi-out. NAS delays also include airspace, ATC and non-extreme weather, and BTS may split one delay of 15+ minutes across several causes.
- **Not available:** rejected slot requests (cannot be inferred from delays), search demand, terminal and gate capacity, airport revenue.
- **Context only:** noise rules (e.g. SNA's curfew and flight cap), regulation, airline strategy.

## 6. Answer structure

The shape and length fit the question. Real values in plain units (e.g. "+3.1M passengers", "81.0% of seats"), formatted in code; no percentiles or ranks in the answer.

- **Comparing or ranking airports:** a 1-2 sentence opening (no "Short answer" heading); a table with one column per airport, all five Need metrics with their weights, then the final Expansion Need (partial or "Insufficient data" when marked) and Feasibility Evidence; "What each row means", one plain line per row (texts from code); "AI interpretation (not part of the score)" (in Hebrew: "פרשנות ה-AI (לא חלק מהציון)"), at most 2 bullets; then a short closing note, "Supporting metrics (not part of the score)", with one line per top airport (up to 5): Missing Routes, Seat Capacity Gap and Connecting Traffic Dependency, written in code.
- **One airport, routes, live status, follow-ups:** the answer first, then only the numbers that matter.
- **Methodology** ("what does Medium mean?"): a few sentences, no table, no tools.
- **Limitations:** one sentence, only when a limitation or assumption changes the conclusion (e.g. "HVN has no delay data, so its score is partial"). No fixed limitations section.
- Data answers end with "Data: BTS, as of <month>" and an offer of more detail.

## 7. Data layer

Rule: use an API wherever one exists; download official files only where none does.

| Source | Access | Table | Refresh |
|---|---|---|---|
| T-100 airport-level | API (Socrata, data.bts.gov `r495-tyji`) | `t100_airport_monthly` (4 years, for growth) | Monthly |
| T-100 Segment | File (transtats form, zip CSV); if the form is down, the month comes from the snapshot | `t100_route_monthly` | Monthly |
| DB1C Market | File (monthly zip, ~2 GB, link read from the bts.gov Market page); passengers ×2.5 | `db1c_od_monthly` | Monthly |
| On-Time | File (monthly zip, ~30 MB) | `ontime_monthly` | Monthly |
| OurAirports | File (`airports.csv`, `runways.csv`, US in-scope only) | `airports`, `runways` | Monthly |
| IEM ASOS | API (`asos.py`), on demand per airport | `weather_ifr` | Cached per airport-year |
| FAA NAS Status | API (`nasstatus.faa.gov/api/airport-status-information`) | none (live) | 5-min in-memory cache |

**Storage:** one local DuckDB file, `data/airports.duckdb` (`@duckdb/node-api`).

**Separation:** the data pipeline (`pipeline/`, run by `npm run data:build` / `data:refresh`) is separate from the server and agent (`src/`). The pipeline writes the DuckDB file; the server only reads it. They share no code, only the table and view names.

**Flow per monthly file:** download zip to `data/raw` → unzip → DuckDB `read_csv` with only the needed columns → insert a monthly summary per airport, route or O&D pair → delete the raw files. P10 taxi-out uses `quantile_cont`; percentiles use `percent_rank`.

**Serving:** view `airport_profile` joins the last 12 months and computes metrics and percentiles. Agent tools read it through a NestJS `MetricsService`.

**Snapshots (what we did for the exam):** every summary table is committed as a snapshot in `data/snapshots` (Parquet, about 3 MB in all, plus a JSON file per table with the source, months covered and build date).
- `npm run data:build` (and `npm start` when the database is missing) builds `data/airports.duckdb` from the snapshots in under a second, with no network.
- `npm run data:refresh` downloads every source live, adds only the missing months, and saves the snapshots again. `npm run data:refresh -- ontime` refreshes one source.
- **Why:** the BTS bulk files are large and slow to get. DB1C is about 2 GB per month (23 GB for a year). On build day, bts.gov sometimes served 70 KB/s, and the transtats form went down for a while. A reviewer should not wait hours or depend on that.
- **Trade-off:** the historical data is frozen at the snapshot date, and answers state the "as of" month. FAA NAS Status and IEM weather stay live per question.
- **Coverage:** every snapshot holds September 2025 to August 2026 (T-100 airport: 48 months); the months are listed in each JSON file.

**App data:** no users or auth. Conversation history is kept in server memory (a Map by sessionId) and is lost on restart (stated limitation).

**In production:** same flow, each step more robust. The NestJS service barely changes: the same SQL points at the warehouse.
- **Raw zone:** raw files kept unchanged in S3, for lineage and reprocessing without downloading again.
- **Format:** converted to Parquet, partitioned by month.
- **Transformations:** summary tables as dbt models with data tests (e.g. load factor ≤ 100%, no missing month).
- **Warehouse:** BigQuery or Snowflake, or Parquet with DuckDB.
- **Scheduling:** an orchestrator (e.g. Airflow) runs the monthly refresh with retries, resume of large downloads and failure alerts; no snapshots in git.
- **Snapshots:** each run is versioned; each agent answer is stored with its snapshot version.
- **App data:** users, conversations, saved analyses and audit log in Postgres; Redis for active sessions; SSO auth.
- **Up-to-date data (paid live APIs):** BTS stays as the free, audited baseline; these replace the 3-4 month lag. The exam uses only free public sources; these APIs need paid accounts, so they are listed for production only.

| Need | Live API (paid or account) |
|---|---|
| Passengers, seats, schedules by route (incl. future schedules) | OAG Schedules API, Cirium SRS / Diio |
| O&D demand and fares (incl. international) | Cirium Diio, OAG Traffic Analyser, IATA DDS, ARC |
| Flight status, delays, taxi times | FlightAware AeroAPI, Cirium FlightStats |
| Official delays, taxi-out, runway capacity | FAA ASPM (account) |
| Rejected slot requests (true unmet demand) | IATA slot data (confidential) |

## 8. Agent tools

Principle: a few generic tools per data type or operation, composed by the agent. No tool per question. All numbers are computed in code; the LLM only picks tools and parameters, and explains.

| Tool | Does |
|---|---|
| `find_airports` | Filter by state, region, codes, passenger range, runway length. Returns codes and runways |
| `get_airport_metrics` | Raw metrics and percentiles for a list of airports, including connecting share and Connecting Traffic Dependency (supporting evidence). Params choose which metrics and the analysis period, so only what is needed goes to the model. IFR share fetched only when requested |
| `rank_airports` | Input: airport codes, optional weights. Reads metrics from DuckDB itself (never via the LLM); percentiles vs a fixed reference population (all in-scope airports). Weights must sum to 100%; otherwise normalized and stated in the reasons. Returns all five metric values, Need (partial or Insufficient data when marked), Feasibility Evidence, reasons, and, for the top 5, a supporting note (Missing Routes, Seat Capacity Gap, Connecting Traffic Dependency) as supporting evidence, not in the score |
| `analyze_route_demand` | Missing Routes, Seat Capacity Gap per route-month, potential additional flights (an estimate), supply trend, long-haul share (distance threshold), top destinations, load factor per route for every route with a summary ("8 of 70 routes above 85% full, 20% of seats"). Supporting detail; the score keeps the airport-level load factor |
| `check_live_status` | FAA NAS Status. Current context only, never evidence for causes of historical congestion |
| `custom_analysis` | For questions no other tool answers (e.g. "biggest jump in taxi-out this summer vs last summer"). The LLM writes the calculation as one SQL query plus a one-sentence `method`. Never used for scoring or ranking. Guardrails: separate read-only DuckDB connection; allowlist of tables and views, checked by parsing the query; no file or network access (`enable_external_access=false`, `lock_configuration=true`, no extension autoload, so `read_csv`, `httpfs`, `COPY`, `ATTACH` are blocked); 10 s timeout, `memory_limit`, thread limit, 200-row limit. Every result is marked `source: "llm_derived"` |

**Sample questions:**
- New England expansion: `find_airports` → `rank_airports`
- LAX vs SNA congestion: `get_airport_metrics`
- Anchorage long-haul share: `analyze_route_demand`
- SFO unmet demand and why: `analyze_route_demand` + `get_airport_metrics` + `check_live_status`

**LLM-derived analysis:** a `custom_analysis` result is the third kind of information, next to tool results and the AI interpretation. The numbers come from our data, but the method is the LLM's. The answer shows it in its own section titled "LLM-derived analysis (not our scoring model)", with the method in one sentence and the SQL, so anyone can check it. It never enters Need, Feasibility or a ranking.

**Deterministic logic:** Need, Feasibility rules, Congestion Index, Missing Routes, Seat Capacity Gap and reasons are all in code; the same question gives the same numbers. Unit tests cover the formulas (e.g. 950 passengers on 1,000 seats → gap of 118).

**What the agent answers** (this list goes into the system prompt):
- **Always:** ranking, comparison, airport metrics, routes, seasonality, live status, methodology, follow-ups. For in-scope US airports, last 12 months.
- **Partially:** "why" (consistent-with signals only), Feasibility (mostly Medium or Unknown), unmet demand (proxy, domestic only), custom analysis (LLM-derived method, not our scoring model).
- **Not answered, and the agent says so:** non-US or out-of-scope airports, international O&D, costs, revenue, ROI, terminals, gates, land, forecasts, slots, search demand, fares.

## 9. System prompt (outline)

Single source of truth: the formulas, weights, thresholds and business definitions in the prompt are filled in from the code's configuration (`src/scoring/constants.ts`, `src/data/constants.ts`), so changing a weight in code changes what the prompt says. A test checks the values the server repeats from the data build.

1. **Role:** an analyst for US airport infrastructure investment.
2. **How it works:** understand the question, choose tools, combine the results, check the data is enough, conclude. The model never computes metrics, scores or Feasibility itself.
3. **Kinds of information:** tool results (no per-number "from data" label), AI interpretation (its own labeled part, general knowledge marked), and custom analysis (its own section with method and SQL). General knowledge never changes a score; if it conflicts with the data, the data wins.
4. **Tools:** dedicated tools first; `custom_analysis` only when they cannot answer. Methodology questions need no tools.
5. **Reasoning rules:** correlation is not causation ("consistent with", never proof); no investment recommendation when the evidence is not enough.
6. **Definitions:** weights, formulas, thresholds and levels, generated from the configuration.
7. **Answer format:** section 6.
8. **Coverage, follow-ups, language:** what we answer fully, partly or not at all; "what about X?" and "without Y"; English by default, or the user's language.

## 10. Key tradeoffs

- **Snapshots vs live downloads:** the build runs offline in a second and is reproducible; the history is frozen at Aug 2026, so answers state the "as of" month (§7).
- **Proxies vs ground truth:** Need measures capacity pressure (growth, load factor, delays, taxi-out), not revenue, ROI or terminal/gate capacity, which have no public data (§1).
- **Percentiles vs absolute values:** robust to outliers and comparable across metrics, but mostly size-independent, so a small fast-growing airport can outrank a large hub; weights are a parameter the analyst can change.
- **Deterministic code vs LLM flexibility:** the same question gives the same numbers, and they are tested; questions the tools don't cover go to `custom_analysis`, which is labelled and never scored.
- **Generic tools vs one tool per question:** 6 tools that combine for any question, at the cost of more planning steps for the LLM (§8).
- **Domestic O&D only (DB1C):** unmet demand excludes international traffic.
- **In-memory chat history:** simple, lost on restart.

## 11. Where and how AI is used

- **Model:** Claude (default) or OpenAI, in a LangChain tool-calling agent, at most 25 steps.
- **The LLM does:** understand the question and resolve places ("LA" → LAX), choose tools and parameters (including weights in follow-ups), and write the answer from the reasons the code computed.
- **The LLM also writes:** an "AI interpretation" part (labelled, general knowledge marked) and `custom_analysis` SQL (sandboxed, read-only, marked `llm_derived`).
- **The LLM never does:** compute a metric, Need, Feasibility, the Congestion Index or a ranking. All of these are in code with unit tests, and `rank_airports` reads values from the DB, not from the model.
- **Guardrails:** the prompt's weights and thresholds are generated from the code constants; when the data and general knowledge conflict, the data wins.
- **Non-deterministic:** wording, tool choice, place resolution and custom SQL. The numbers themselves are deterministic.
