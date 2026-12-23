\<div align="center">
&#x20; \<img src="assets/hero.png" alt="Interlock AI: Two Futures — cinematic illustration of a gate coordinating autonomous agents" width="100%"/>
&#x20; \<h1>Interlock AI · Two Futures\</h1>
&#x20; \<p>\<strong>Prove before execution. Preserve safe concurrency.\</strong>\</p>
&#x20; \<p>Verified coordination for autonomous AI agents — a bounded prototype that keeps conflicting tools from committing to the same constrained resource.\</p>
&#x20; \<p>
&#x20;   \<a href="https\://interlock-ai-lab.bronzyvine1024.chatgpt.site/#futures">\<strong>▶ Launch the live demo\</strong>\</a>
&#x20;   \&nbsp;·\&nbsp;
&#x20;   \<a href="#quick-start">Run locally\</a>
&#x20;   \&nbsp;·\&nbsp;
&#x20;   \<a href="#engineering-evidence">Engineering evidence\</a>
&#x20;   \&nbsp;·\&nbsp;
&#x20;   \<a href="source/DEVELOPER_API.md">Developer API\</a>
&#x20; \</p>
&#x20; \<p>\<strong>v0.6.0\</strong> · Zyrelyx Global AI Hackathon · JavaScript · Groq (optional) · Cloudflare D1 / SQLite\</p>
\</div>

---

## Why Interlock exists

> An intelligent decision is not necessarily a safe **collective** decision.

When multiple agents read the same available stock, budget, or order state, each may make an individually valid decision. If they commit together without coordination, the aggregate result can break a business invariant.

![Illustrative problem and solution: a refund and replacement would both exceed Order A's single-resolution limit; Interlock permits one and preserves independent Order B]\(assets/problem-solution.png)

*Illustrative scenario using fictional business state; not a production transaction.*

### One idea, two futures

| Without Interlock | With Interlock |
| :- | :- |
| Independent agents decide from a synchronized stale read. | Agents work under a verified resource-specific guard. |
| Both actions can commit against Order A's single-resolution limit. | The fresh invariant and atomic commit gate prevent a conflicting action. |
| Independent Order B can complete, but Order A's invariant is violated. | Independent Order B still completes without unnecessary global serialization. |

## Try the real prototype

[!\[Actual public prototype in policy mode with annotated walkthrough\](assets/product-demo.png)](https://interlock-ai-lab.bronzyvine1024.chatgpt.site/#futures)

The demo compares two isolated server runs and replays actual completed server events. **It is not a prerecorded mock-up or a real-time event stream.** No API key is required in policy mode.

1. Open [Two Futures](https://interlock-ai-lab.bronzyvine1024.chatgpt.site/#futures) and select duplicate customer resolution.

2. Choose **Policy agents** and run both futures.

3. Inspect the blocked agent, resource limits, selected guard and recorded decision evidence.

4. Open [Developer API](https://interlock-ai-lab.bronzyvine1024.chatgpt.site/#developer), select **Apply & lose acknowledgement**, then **Recover pending deliveries**.

5. Explore the Conflict Lab, custom scenarios, bounded verification, SDK and benchmark reports.

\<details>
\<summary>\<strong>Optional Groq native tool calling\</strong>\</summary>

Connect your own key using the built-in panel to test the LLM decision path. The model proposes one of the declared tools and validated arguments; the gateway retains commit authority. The policy demo does not require Groq credentials. Never commit credentials or include private receipt capabilities in screenshots.

On 23 December 2026, both completed worlds recorded actual Groq decisions. In that synthetic run, unprotected Order A reached 2/1 while protected Order A and independent Order B finished at 1/1 each.

![Visualization of a verified live Groq comparison]\(assets/live-groq-results.png)

[Read the live-provider audit](evidence/live-groq-audit.txt).

\</details>

## How it works

![Architecture: declared effects, guard synthesis, independent replay, policy or Groq agents, runtime gate, D1 or SQLite, and authenticated staging tool]\(assets/architecture.png)

Interlock separates planning, verification, and execution. It enumerates candidate coordination scopes against a supported **bounded monotonic-resource model**, chooses a verified scope that preserves useful concurrency, then independently checks allowed schedules. The runtime uses scoped leases, fresh-state invariants and version-checked durable writes.

### Execution path

```mermaid
flowchart TD
    A["Agent task + declared effects"] --> B["Enumerate candidate guard scopes"]
    B --> C{"Independent bounded verification"}
    C -->|Verified| D["Acquire resource-scoped lease"]
    C -->|No verified candidate| X["Reject unsafe plan"]
    D --> E["Policy or Groq proposes declared action"]
    E --> F{"Lease valid and fresh invariant holds?"}
    F -->|No| G["Reject / abort"]
    F -->|Yes| H["Version-checked atomic state commit"]
    H --> I["Durable outbox and stable delivery ID"]
    I --> J["Authenticated synthetic staging tool"]
    J --> K["Receipt + execution evidence"]
```

- **Guard synthesis and independent replay** — [web/engine.js](source/web/engine.js)

- **Durable execution** — [runtime/durable.js](source/runtime/durable.js), scoped leases, expiry/fencing, CAS and invariant checks.

- **Agent orchestration** — [runtime/gateway.js](source/runtime/gateway.js), bounded policy or optional Groq native tool calls.

- **Independent clients** — [runtime/clients.js](source/runtime/clients.js) and [JavaScript SDK](source/web/sdk.js).

- **External tool adapter and recovery** — [runtime/staging.js](source/runtime/staging.js), [separate staging service](staging-service/README.md).

\<details>
\<summary>\<strong>Visualize the commit decision\</strong>\</summary>

![Decision flow: acquire lease, propose action, validate effect, then atomic commit and delivery or reject]\(assets/decision-flow\.png)

\</details>

## Engineering evidence

![Benchmarks: 35 of 35 tests, 18 of 18 cases, 11,256 model schedules, and local p95 latency comparison]\(assets/benchmarks.png)

**Verified audit: 23 December 2026.** The measured workload is synthetic; all three strategies use local SQLite and a fixed 20 ms artificial decision delay.

| Evidence | Observed result |
| :- | -: |
| Automated tests | 35/35 passed |
| Constructed bounded cases | 18/18 verified |
| Raw modeled schedules | 11,256 |
| Unsafe unprotected modeled schedules | 7,444 |
| Violating local runs — uncoordinated | 36/36 |
| Violating local runs — global serialization | 0/36 |
| Violating local runs — scoped Interlock | 0/36 |
| Local p95 latency at 12 concurrent runs — global | 131.31 ms |
| Local p95 latency at 12 concurrent runs — scoped | 86.51 ms |
| Relative local p95 reduction | 34.12% |

[Automated test output](evidence/automated-tests.txt) · [Build log](evidence/build.txt) · [Bounded checker](evidence/model-checker.txt) · [Model reference results](evidence/model-reference-results.json) · [Runtime benchmark recheck](evidence/local-runtime-recheck.json) · [Live verification](evidence/live-audit.txt)

### Safety with useful concurrency

![Scoped concurrency chart: 30 safe admissible schedules versus 6 under global serialization; 60 of 90 baseline schedules unsafe and 0 of 30 guarded unsafe]\(assets/scoped-concurrency.png)

For **one modeled duplicate-resolution fixture**, scoped coordination admitted 30 safe schedules versus 6 with a global lock. This is **5× the admissible schedule count**, not 5× application throughput. The local p95 measurements above are separate runtime measurements.

### Failure recovery

![Staging recovery diagram: guarded commit, acknowledge loss, retry the same ID; 2 of 2 delivered, one deduplicated retry, zero resource violations]\(assets/staging-recovery.png)

A separate authenticated staging service confirmed two synthetic deliveries, including one deduplicated retry after an intentionally lost acknowledgement. Guarded state and outbox preserve the accepted action and stable delivery identity. The local integration test restarts both stores before recovery.

## What's different?

Interlock complements agent frameworks, workflow orchestrators and databases: it explicitly connects **declared effects, bounded schedule verification and runtime authorization** at a shared-resource commit boundary. It does not claim to replace these systems or invent all underlying concurrency mechanisms.

| Practical capability | Interlock prototype |
| :- | :- |
| Multi-agent reasoning | Policy agents; optional Groq native function calling |
| Coordination scope | Derived and checked within a bounded model |
| Shared state | D1 or SQLite with version-checked commits |
| Failure handling | Lease expiry/fencing, idempotent commit replay, outbox delivery |
| Developer integration | REST API, JavaScript SDK, independent synthetic staging tool |
| Inspectable evidence | Two isolated futures, completed-event replay, decision records, tests and benchmarks |

[Research and competitor positioning](source/RESEARCH.md) · [Design trade-offs](source/DESIGN_NOTES.md)

## Quick start

**Prerequisite:** Node.js 22.13 or newer (audited using Node 24). No third-party npm dependencies are required.

```bash
git clone https://github.com/Ananya6Daitkar/Interlock.git
cd Interlock/source

npm run build
npm test
npm run benchmark
npm run benchmark:runtime
npm start
```

Open [http://localhost:3000](http://localhost:3000). Policy agents work without API credentials. The runtime benchmark regenerates the local report with your machine's results. Run `cp .env.example .env` only if you need optional local configuration; export server variables via your own secure environment according to the [setup documentation](source/README.md). Never commit a real key.

\<details>
\<summary>\<strong>Repository map\</strong>\</summary>

```text
Interlock/
├── README.md                 visual project documentation
├── assets/                   hero, illustrations, diagrams, measured evidence
├── source/
│   ├── web/                  frontend, model checker, SDK
│   ├── runtime/              API, leased state, gateway, outbox
│   ├── drizzle/              D1 migrations
│   ├── staging/              local synthetic staging tool
│   ├── scripts/              build and runtime benchmark
│   ├── test/                 test suite and model benchmark
│   ├── README.md             original technical documentation
│   ├── DEVELOPER_API.md       API and SDK integration
│   ├── DESIGN_NOTES.md        architecture and trade-offs
│   └── RESEARCH.md            prior work and positioning
├── staging-service/          independently deployable synthetic ledger
├── evidence/                 recorded test, benchmark and live audit artifacts
├── DEVPOST_SUBMISSION.md      project story
└── DEMO_RECORDING_PLAN.md     reproducible demo plan
```

\</details>

## Responsible scope and roadmap

- This is a **working bounded prototype**, not an enterprise safety certification. Models cover supported scenarios and positive monotonic resource effects, not arbitrary APIs or every distributed execution.

- The public demo uses isolated synthetic state; staging writes are synthetic. No actual payments, refunds, or shipments are executed.

- Groq tool arguments are validated outside the model; the public policy demo requires no key. Receipts are capability-bound and should remain private.

- Further work includes wider tool contracts and distributed recovery, hosted load tests, tenant isolation, security review and real customer trials.

- Potential users are multi-agent application developers in order support, inventory and procurement. Usage-based gateway pricing is a commercial hypothesis, not demonstrated revenue.

\<div align="center">
&#x20; \<h2>Reason freely. Commit with proof.\</h2>
&#x20; \<p>Interlock AI · Zyrelyx Global AI Hackathon 2026\</p>
&#x20; \<p>\<a href="https\://interlock-ai-lab.bronzyvine1024.chatgpt.site/#futures">\<strong>Experience both futures →\</strong>\</a>\</p>
&#x20; \<sub>Presentation imagery includes conceptual illustrations; the prototype capture and benchmark graphics are based on recorded results.\</sub>
\</div>
