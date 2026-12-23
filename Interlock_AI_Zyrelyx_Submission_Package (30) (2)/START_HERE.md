# Interlock AI — Zyrelyx submission package
**Version:** 0.6.0 | **Audit:** 23 December 2026 (IST)

## Judge access
- Public live build: https://interlock-ai-lab.bronzyvine1024.chatgpt.site
- Source: the `source/` directory is an exact tracked snapshot of the deployed commit `9b11f8b56769f9ae247caedb032383f042c2b460`.
- Independent staging service: `staging-service/`, tracked snapshot `d44b5c2763441c9b3c4e7b0de5f3e60ab93ee7a9`. The hosted service is private; the public prototype calls it using a restricted service credential. Judges should use Developer API, not directly access that private site.
- No API key is required for the policy mode or local tests. The optional Groq mode needs a user's own credential and a successful provider connection. No real API keys or live database contents are included.

## Reproduce locally
Node 22.13+ (verified Node 24). From `source/`:
```sh
npm run build
npm test
npm run benchmark
npm run benchmark:runtime
npm start
```
Open http://localhost:3000. No npm dependencies beyond Node. See source/README.md, source/DEVELOPER_API.md, source/RESEARCH.md and source/DESIGN_NOTES.md. The runtime benchmark rewrites web/runtime-benchmark.json; the package's committed source retains the deployed timing report. A separate fresh measurement is in evidence/local-runtime-recheck.json.

## Current evidence
- Successful version 6 public publication; live browser showed engine 0.6.0 and durable state online.
- 35/35 automated tests passed, zero skipped or failed; build passed.
- 18/18 bounded reference and variant cases independently verified; 11,256 raw modeled schedules; 7,444 baseline-unsafe schedules and zero selected-guard violations. Not a production latency benchmark.
- 108 fresh local SQLite measured runs (36 per strategy). Unprotected: 36/36 violating; global: 0/36; scoped: 0/36. At 12 concurrent isolated runs, local p95 scoped 86.51ms vs global 131.31ms. Fixed three-agent fixture and 20ms artificial decision delay; not hosted throughput.
- Live duplicate-resolution run: unprotected 3 committed and 1 violated resource; protected 2 committed and 0 violations. Guard scope order; model proof 60/90 unsafe baseline schedules vs 0/30 guarded, 30 vs 6 globally serialized interleavings. This is 5x admissible schedule count, NOT 5x runtime throughput.
- Live independent staging run: tool confirmed applying an action; injected acknowledgement loss; recovery confirmed 2 accepted / 2 delivered, 1 deduplicated retry and 0 invariant violations. The separate staging tool writes only its synthetic ledger.
- Provider unit tests use mocks; a separate completed live Groq run was verified after the user connected their own key. Both persisted worlds record Groq decision sources; Order A exceeded its limit without coordination (2/1) and respected it with coordination (1/1). See evidence/live-groq-audit.txt. No real production transactions, production SLA, certified security or customer traction claims.

## Submission checklist
Official requirements: https://zyrelyx-global-ai-hackathon.devpost.com/ and https://zyrelyx-global-ai-hackathon.devpost.com/rules
Deadline 31 Dec 2026, 8:45 PM IST.
- [x] Working public build.
- [x] Source snapshot, technical architecture and reproducible local setup.
- [x] Engineering evidence, source disclosures and Devpost text prepared.
- [x] Live Groq model execution verified in both worlds.
- [ ] Make source accessible to judges (upload source/ to your own public repository, or attach the source package using an organizer-supported method). Verify access without being signed in.
- [ ] Record and upload a real end-to-end walkthrough following DEMO_RECORDING_PLAN.md. Avoid exposing secrets or long receipt capability codes.
- [ ] Add demo video URL, source URL, live site URL, teammate details, and truthful Devpost write-up; confirm eligibility and credits.
- [ ] Submit and verify Devpost displays the accepted entry before the deadline.

The app's policy workflow is ready to demonstrate. This package is not an uploaded Devpost entry and does not substitute for the required technical video.
