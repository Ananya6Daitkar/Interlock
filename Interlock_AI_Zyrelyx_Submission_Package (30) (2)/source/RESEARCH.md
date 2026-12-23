# Interlock AI — problem validation, positioning and judging map
Updated 23 December 2026. Links point to the primary papers, product documentation and contest rules. This is desk research, not interviews or paid customer validation.

## Problem statement
Independent AI agents can each make locally valid decisions from stale shared state, yet jointly violate a global business invariant after tool calls commit. Interlock is a bounded coordination gateway that synthesizes candidate lock scopes from declared tool effects, independently checks eligible schedules, then enforces the selected rule, durable leases and a fresh commit check.

## Evidence of real demand
- [Position: Multi-Agent Systems Should Prioritize Concurrency Control (PMLR, 2026)](https://proceedings.mlr.press/v306/yang26dy.html): frames failures with simultaneous state mutations and long inference windows as concurrency problems. Explicit conflict checks and isolation are an engineering response, not just better prompts.
- [CoAgent: Concurrency Control for Multi-Agent Systems (2026 preprint)](https://arxiv.org/abs/2606.15376): studies multiple coding, DevOps and document agents working on shared systems. It is a close research comparator, pursuing repair and speculative writes under a preselected serialization order. Its reported numbers are NOT Interlock benchmarks.
- [Tracking State Footprints: How Agents Can Transact (2026 preprint)](https://arxiv.org/abs/2610.03140): makes the state-footprint and transaction framing explicit; describes lost updates and stale reads across databases and tool interfaces.
- [Shopify inventorySetQuantities API](https://shopify.dev/docs/api/admin-graphql/latest/mutations/inventorySetQuantities): direct operational evidence of stale-write protections in inventory tooling. Compare-and-swap rejects updates against a stale starting quantity; this is an analogous business requirement, not evidence that Shopify uses Interlock.
- [Temporal Activity Definition](https://docs.temporal.io/activity-definition): recommends idempotent activities, since retries can duplicate side effects. It also explains the need for idempotency keys on external payment calls.
- [Coordination Avoidance in Database Systems](https://arxiv.org/abs/1402.2237) and [automatic synchronization synthesis](https://research.ibm.com/publications/abstraction-guided-synthesis-of-synchronization) provide prior foundations. We make no claim to invent locking, CAS, invariant verification, or concurrency control.

Target users: developers building multi-agent order processing, procurement, inventory and developer workflows. The public demo uses synthetic business invariants; no claim of customer adoption, production loss avoided, or universal guarantees.

## Competitive landscape
These are overlapping frameworks and research alternatives described by their primary documentation, not unsupported product feature exclusions. Interlock is a small prototype that can complement these systems.

| Comparator | Documented emphasis | Interlock distinction / implication |
|---|---|---|
| [Microsoft AutoGen](https://microsoft.github.io/autogen/stable/user-guide/core-user-guide/design-patterns/group-chat.html) | Agent collaboration through message patterns, group-chat manager and turn selection. [GraphFlow](https://microsoft.github.io/autogen/dev/user-guide/agentchat-user-guide/graph-flow.html) provides structured execution. | Interlock focuses on the shared-resource commit boundary rather than replacing conversation orchestration. |
| [LangGraph](https://docs.langchain.com/oss/python/langgraph/persistence) | Checkpoints and stores for durable agent state, recovery and memory. | Interlock adds a bounded search over safety-oriented scope candidates and a separate checker for declared business invariants. Persistence is complementary, not unique. |
| [Temporal](https://docs.temporal.io/durable-execution) | Durable workflows replay event history after failure; idempotent activities and retries. | Interlock's distinctive question is which agents may safely share a resource scope, not generic workflow continuation. Temporal has stronger general durability; Interlock only fences expired bounded leases. |
| [CoAgent](https://arxiv.org/abs/2606.15376) | LLM-mediated transactional repair, speculative undo/reordering of declared tools. | Closest research comparator. Interlock's intentionally smaller approach chooses verified scope locks before writes and enforces numeric invariants at commit. No empirical superiority claimed. |
| [Shopify CAS](https://shopify.dev/docs/api/admin-graphql/latest/mutations/inventorySetQuantities) | Domain-specific stale inventory update check. | Interlock couples multi-tool declared effects and scope synthesis; it does not replace authoritative external service-level validation. |

## Three defensible USPs
1. **Synthesize, then verify:** enumerate candidate synchronization scopes and independently replay bounded schedules against declared resource invariants.
2. **Preserve safe concurrency:** choose the verified candidate admitting more modeled interleavings than global serialization, where possible. Atomic CAS, scoped lease tokens and fresh checks guard actual isolated writes.
3. **Make safety inspectable:** two futures replay real executed gateway events, inspect per-agent decisions, inject an interrupted worker, export a SHA-256 evidence receipt and recover it via a short-lived capability code.

## Official Zyrelyx rubric map
[Official judging criteria](https://zyrelyx-global-ai-hackathon.devpost.com/)
- Engineering (35%): bounded synthesizer/verifier, durable CAS, scoped leases, fail-closed commit gate, tests, external sandbox catalog read, optional Groq structured model decisions.
- Originality (25%): safety scope synthesis combined with actual inspectable before/after execution. Related work explicitly credited.
- Utility and scalability (25%): order, inventory and budget examples; independent work remains logically concurrent. Bounded 2–4 agents; no production throughput claim. Anonymous runs separated by random identifiers; keys not stored.
- Execution and clarity (15%): guided demo, Two Futures, challenge scenarios, receipt export/replay, benchmark and research navigation. Live walkthrough video and Devpost submission still need to be prepared.

## Evidence boundary
The checker exhaustively enumerates supported monotonic-resource scenarios, not arbitrary API behavior or every real-world schedule. Benchmark: 18 cases, 11,256 raw modeled schedules, 7,444 unsafe baseline schedules, 18 verified selected guards with zero modeled violations. Example: 60/90 unsafe baseline vs 0/30 guarded schedules; 30 scoped admissible vs 6 global serialized schedules (5× schedules, NOT 5× throughput). External DummyJSON product data is test catalog data, read-only. All writes are to isolated test state. Live Groq requires a valid visitor key and is not claimed tested until an actual provider succeeds. No production service integration, general crash-resume, multi-tenant enterprise security certification or guaranteed hackathon score is claimed.
