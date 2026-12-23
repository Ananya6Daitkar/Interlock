# Interlock AI — Two Futures v0.6
Autonomous coordination and conflict prevention for multi-agent systems. Original bounded prototype: executable agents, database-backed transactional coordination, independently checked synchronization rules and interactive side-by-side evidence.

## Quick start
Node 22.13 or newer (Node 24 used for testing); no third-party npm dependencies.
```sh
npm run build
npm test
npm run benchmark
npm run benchmark:runtime
npm start
```
Open http://localhost:3000. Local Node uses a SQLite adapter for the same prepared-statement/CAS gateway; hosted Worker uses Cloudflare D1 via binding DB. The migration under drizzle is schema-only. Local .interlock-state.sqlite, .env and .env.local are ignored. For local LLM use, set GROQ_API_KEY server-side, optionally GROQ_MODEL (default openai/gpt-oss-20b). The public demo deliberately ignores any server-owned Groq key when INTERLOCK_PUBLIC=1. Visitors may connect their own key temporarily; it is held in page memory, sent only to the fixed backend/Groq URL and never persisted in run state or returned in receipts. Provider docs: https://console.groq.com/docs/text-chat and https://console.groq.com/docs/tool-use. Policy agents require no key. Use only fictional data.

## Judge walkthrough
1. Run both futures with the duplicate-resolution scenario. Baseline reads are synchronized to expose a stale-read race; protected workers contend for real isolated durable state. Inspect the replacement worker decision.
2. Enable Inject worker interruption (policy mode), run again, watch the expired lease fenced out while another worker acquires its scope.
3. Load external catalog to fetch sample stock from DummyJSON. The server records a catalog capability and builds a competing allocation scenario from its stock. All reservation writes remain within Interlock.
4. Export the run record and optionally recover it using its random receipt code within 24 hours. A receipt is a capability, not an account-level access guarantee; share only with intended viewers.
5. Open Developer API. Run independent HTTP clients; inject interruption, retry the same task after lease expiry, reject the stale lease, and repeat a successful commit to see the original outcome rather than another write. Download the SDK and measured local report.
6. In Developer API, Apply & lose acknowledgement, then Recover pending deliveries. The private staging tool is a separate deployed service with its own database; it accepts only fixed synthetic order resolutions. The local integration test restarts both stores before resumption.
7. Run 12 live samples for a bounded deployment smoke test. Export observed evidence.
8. Open Judge presentation for the animated pitch and downloadable submission/video plan. Feedback & validation collects voluntary, receipt-bound choices; no individual customer claims.
9. Explore Conflict Lab, scenario editor, benchmark and Research & evidence.

## Architecture
- web/: Two Futures replay, guided walkthrough, challenge lab, benchmark, editor, Developer API and research.
- runtime/durable.js: actual shared D1 or local SQLite compare-and-swap state, scoped lease ownership, expiry/recovery, current-state invariant checks, idempotent one-use lease tokens and isolated run receipts. Every write checks version and expiry; stale workers cannot overwrite a newer state.
- runtime/clients.js: independent capability-scoped agent requests, controller-only inspection, recovery and replay.
- runtime/staging.js: transactional outbox delivery with stable identities, partial failure and acknowledgement-loss recovery. staging/worker.js: separate authenticated synthetic tool service and independent ledger.
- runtime/feedback.js: voluntary receipt-bound aggregate validation survey, no names/emails. runtime/smoke.js: bounded live HTTP samples.
- web/sdk.js: browser/Node integration SDK; DEVELOPER_API.md describes the API and its trust boundary.
- runtime/api.js: paired server runs, health and optional model connection, read-only external catalog, receipt retrieval, basic provider/user run bounds (IP-window limiting when a trusted proxy header exists).
- runtime/gateway.js: policy/Groq native two-function tool-call adapters and dependency-free in-memory comparison for tests without a durable binding.
- web/engine.js: bounded candidate enumeration and independent exhaustive replay for 2–4 agents and positive monotonic resource effects.
- scripts/build.mjs: original dependency-free single-module Cloudflare Worker with embedded assets.
- test/: local SQLite concurrency, fencing, crash injection, API, mock provider, catalog validation, proof and benchmark tests.
- RESEARCH.md: primary-source problem validation, competitor matrix, differentiation, disclosures and judging alignment.

Each comparison isolates both worlds. Baseline uses synchronized stale reads deliberately; protected execution uses verified scope locks spanning read/decision/commit and a fresh invariant gate, with atomic version-checked writes. The browser replays completed events, not a live stream. A lease-expired worker is safely aborted and another worker can continue; independent client tasks can retry from persisted state with a new lease, up to two retries; a fully interrupted comparison HTTP run is not automatically resumed as a general workflow. Receipts expire logically at 24h; old rows are pruned on subsequent comparisons or new client workspaces. Do not input personal or business-secret data.

## Evidence and boundaries
Run npm test, npm run benchmark and npm run benchmark:runtime to reproduce. The measured report records 108 local runs (36 per strategy), with 0/36 violating scoped runs vs 36/36 stale-read baseline runs; global serialization also has 0/36 violating runs. The actual wall-clock measurements use local SQLite and a fixed 20 ms synthetic decision delay; these timings do not establish hosted performance. 18 constructed cases; 11,256 modeled raw schedules; 7,444 baseline violating schedules; 18 selected guards passed independent verification. No schedule count is a throughput benchmark. Measured per-run duration includes database/model latency and fault injection, where selected. All business effects are synthetic and bounded; DummyJSON is an external read-only test catalog. Live Groq requires a successful actual provider connection; mock provider tests do not prove live network access. Public mode has bounded inputs, isolated random receipt capabilities, no public run listing and no access to a server-owned model quota. It is not an enterprise security or general production safety certification. Run hashes are integrity digests, not signatures. Authenticated third-party production tool registry, true production business writes, generalized distributed workflow recovery, customer trials and large-scale throughput testing remain future work. The separate staging service is independently deployed and only handles fixed synthetic order writes. Connectivity is demonstrated only after a successful tool acknowledgement. The local two-process restart test validates its recovery semantics.
