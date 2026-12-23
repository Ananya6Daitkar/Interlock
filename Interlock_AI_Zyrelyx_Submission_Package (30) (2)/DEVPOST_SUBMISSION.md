# Interlock AI
**Tagline:** Individually correct agents can be collectively unsafe. Interlock verifies coordination before autonomous tools commit.

## Inspiration
Autonomous customer-support, inventory and procurement agents can make individually valid decisions from stale shared state. A refund and a replacement, for example, may both appear permitted and then collectively violate a one-resolution rule. Interlock focuses on that shared-resource commit boundary, complementing existing agent and workflow frameworks.

## What it does
Interlock derives candidate coordination scopes from declared tool effects, searches for the most permissive verified scope within a bounded model, and independently replays eligible schedules. Its server gateway enforces scope locks spanning read to commit, fresh invariant checks and version-checked durable writes. Compare the same three-agent mission without and with Interlock, inspect actual recorded tool events, challenge custom scenarios, interrupt an agent, and recover deliveries to a separate authenticated synthetic service.

## How we built it
Original JavaScript frontend and orchestration; Cloudflare Worker and D1 with local Node/SQLite adapter; bounded state-space exploration and independent exhaustive checker; compare-and-swap state, capability-scoped leases, expiry/fencing, idempotent commit replay, transactional outbox and fixed authenticated staging tool contracts. REST and a JavaScript SDK support independent clients. Optional Groq native function calling validates the model's requested function and arguments before the gateway acts; policy agents operate autonomously without a key.

## Challenges
We separated reasoning from authority, prevented stale commits after expiry, and kept independent work concurrent while coordinating conflicting actions. We also modeled a lost acknowledgement at an independent service, then retried the same delivery identity rather than issuing another side effect.

## Accomplishments
- 35/35 automated tests passed and source rebuild succeeded.
- 18/18 constructed model cases verified; 11,256 raw schedules explored/replayed; 7,444 unsafe baseline schedules and zero unsafe selected-guard schedules.
- Repeated 108 controlled local SQLite runs: all 36 unguarded runs violated limits; none of the 36 scoped or 36 globally serialized runs did. At concurrency 12, fresh local scoped p95 was 86.51ms versus 131.31ms for global serialization, with a fixed artificial 20ms decision delay.
- Live public demonstration retained 2 valid independent actions while blocking the conflicting action (1 resource violation without, 0 with Interlock).
- Live Groq verification: both persisted comparison runs recorded Groq as their decision source. Unprotected Order A reached 2/1; protected Order A and B finished at 1/1 each.
- Live separate synthetic staging tool recovered 2 deliveries, including 1 deduplicated retry after intentionally dropped acknowledgement, with 0 invariant violations.

These results are bounded sandbox/model evidence, not production safety certification, broad performance conclusions or commercially validated metrics.

## Real-world utility
The initial users are developers operating multi-agent order, procurement and inventory systems. The SDK exposes a practical integration boundary. Potential commercial packaging: a developer gateway with usage-based billing and enterprise audit controls. Customer interviews, tenant isolation, production connectors, independent security review and sustained hosted load testing are future work.

## What we learned
A model deciding what to do is not the same as a system authorizing what may safely happen. Verified resource scopes, fresh commit validation and stable delivery identities make that distinction observable.

## What's next
Evaluate the now-live Groq path across diverse validated scenarios; evaluate broader contracts, real staging-system integrations, hosted performance and design partners. Do not claim that these milestones are already complete.

## Links / credits
- Live demo: https://interlock-ai-lab.bronzyvine1024.chatgpt.site
- Source and architecture: [insert publicly accessible GitHub URL after upload]
- Technical walkthrough: [insert real video URL after recording]
- Platform and external components: Node.js, Cloudflare Worker/D1, SQLite, Groq API (optional), DummyJSON read-only example catalog. The related research and product documentation are cited in source/RESEARCH.md; concurrency control and synchronization synthesis have prior foundations.
- Core prototype development occurred in the competition window; confirm team membership and any additional external assets or assistance disclosures before submitting.

Use fictional data only. The browser replays actual completed server events, not a live event stream; external staging writes are synthetic, not real payments or shipments. No user-owned Groq key should be included in the repository, video or submission.
