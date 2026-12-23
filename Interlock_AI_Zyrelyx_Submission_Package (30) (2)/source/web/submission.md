# Interlock AI — safe coordination for autonomous tools

## Tagline
Independent agents can be individually correct and collectively unsafe. Interlock verifies how they share resources before a guarded tool action commits.

## Devpost project description (submission-ready draft)
**Inspiration.** When agents independently read a shared order, budget or stock level, two locally valid actions can collectively breach a business limit. Existing orchestration and workflow tools offer valuable execution and recovery capabilities; Interlock explores the complementary challenge of deriving and verifying scoped coordination for declared shared resources.

**What it does.** Interlock models business invariants, searches candidate synchronization scopes, and independently replays bounded schedules before committing protected actions through a durable gateway. Compare real sandbox agent executions with and without the selected guard. Each agent has a scoped capability, and expired leases are fenced. Repeated completed commits return the original result. Approved actions can enter a transactional outbox and be delivered to an independently authenticated synthetic order tool, using a stable delivery ID to recover an uncertain acknowledgement.

**How we built it.** JavaScript, Cloudflare Worker/D1 (SQLite local adapter), bounded state-space exploration, compare-and-swap durable state, scoped lease authorizations, native optional Groq function calls, independent verification, REST API and JS SDK. The separate staging service has an independent durable ledger and unique constraints for delivery identity and resource resolution.

**Challenges.** Preserving useful concurrency without weakening safety; independently cross-checking the exploration; separating model decisions from tool authorization; ensuring uncertain delivery does not repeat a side effect.

**Accomplishments.** 18 validated model cases, 11,256 raw modeled schedules, 7,444 unsafe baseline schedules, zero selected-guard modeled violations. In 108 controlled local SQLite executions (36 per strategy), 36 unprotected runs violated invariants and zero scoped runs did. At 12 concurrent isolated runs, scoped p95 was 93.37 ms vs global serialization's 138.04 ms. A separate process restart test persisted two accepted synthetic tool effects and rejected duplicate/conflicting operations after acknowledgement loss.

**What’s next.** Live Groq validation with a user’s key, authenticated third-party staging integrations, real customer design partners, hosted performance validation, broader operation contracts, tenancy and a security review. Current results are bounded sandbox evidence, not proof of production safety, revenue, or hosted throughput.

## 2.5-minute judge/demo video plan
Record the actual public app at 16:9. Do not fabricate results, customer quotes, or mock screenshots of live execution. Keep any API key out of the recording.

| Time | Visual | Narration |
| --- | --- | --- |
| 0:00–0:15 | Judge presentation, "Intelligence is not enough" | "Two individually correct autonomous agents can make an collectively incorrect decision." |
| 0:15–0:35 | Two Futures: run duplicate order resolution | "One refund, one replacement. Both agents read eligibility—but together violate the one-resolution limit." |
| 0:35–0:55 | Pause protected trace, select agents | "Interlock discovers a verified order scope, enforces current-state limits and lets independent support work continue." |
| 0:55–1:15 | Developer API: inject interruption & recover | "Now an agent disappears mid-transaction. Its lease expires; another agent safely completes, and the stale worker is fenced." |
| 1:15–1:40 | Independent tool delivery: apply and lose acknowledgement; recover | "Even across a separate authenticated service, a lost acknowledgement is not a second transaction. Retrying the same delivery ID returns the original receipt." Only narrate this if the displayed response confirms delivery. |
| 1:40–2:00 | Benchmark + Judge presentation | "The checker evaluated 11,256 raw schedules. In local, controlled execution, guarded runs had zero violations. Scoped execution was faster than global serialization on this one fixture." |
| 2:00–2:20 | Feedback & validation; Developer SDK | "The first users are developers and operators sharing orders, budgets and inventory. The SDK makes staged pilots practical. We’re collecting genuine feedback, not claiming customers we don't have." |
| 2:20–2:30 | Title and app link | "Interlock AI: prove before execution, preserve safe concurrency." |

## Judge challenge
Invite the judge to modify a supported scenario, rerun the proof, inspect the result, and deliberately interrupt a worker. No API key is required for policy mode.

## Evidence and limits
The public prototype uses synthetic order/stock/budget data. Optional Groq mode requires the visitor’s own key. The model can request declared functions, never arbitrary actions. The external staging tool is independently deployed and performs synthetic ledger writes only; do not claim real Shopify/payment integration. Measured benchmarks use local SQLite and a fixed artificial decision delay; hosted load and production SLA remain unverified. Self-selected survey counts are not paid customers or verified unique respondents.
