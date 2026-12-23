# Interlock client gateway (v0.6)

Use the public prototype with fictional data, or run the same Worker and SQLite adapter locally with Node 22.13+.

## Independent execution

Download `web/sdk.js` or the Developer API download (`sdk.js`); Node can import the file as an ES module. The REST API accepts JSON POST requests; browser use is same-origin, other services may use HTTPS.

```js
import {interlockClient} from './sdk.js';
const api = interlockClient('http://localhost:3000');
const workspace = await api.createWorkspace('double-resolution');
// In a distributed integration, each worker receives ONLY its own credential.
const outcomes = await Promise.all(workspace.agents.map(async record => {
  const agent = api.agentClient(record);
  const read = await agent.read();
  await agent.decide(read.lease, read.allowed ? 'execute' : 'decline');
  return agent.commit(read.lease);
}));
const audit = await api.inspect(workspace.controller);
console.log({accepted: outcomes.filter(x=>x.event.accepted).length,
  violations: audit.violations.length});
```

The controller capability is read-only. Each agent capability permits only its own declared tool and numerical effects. The server creates a validated fixture and independently checks a selected safeguard before issuing any capabilities. Each client must read, decide, commit; even an execute decision cannot override the fresh invariant check.

## HTTP requests

- `POST /api/client/workspace`: body `{"scenarioId":"double-resolution","faultMode":false}` (or a supported validated `scenario` object). Returns a synthetic workspace ID, controller capability and agent capabilities. Never log tokens.
- `POST /api/client/step`: body `{"credential":"<one agent capability>","action":"read"}`. Returns the authorized snapshot and unique lease.
- `decide`: include `lease` and `decision` ("execute" or "decline").
- `commit`: include `lease`. A repeat of that completed lease returns the original persisted event with `replayed:true`. Expired or wrong leases and illegal phase transitions return HTTP 409. Decide is not retry-idempotent; if uncertain about its response, safely attempt commit once or let the lease expire and retry.
- `abort`: include own `lease`. Aborts without applying effects.
- `retry`: permitted only after abort or lease expiry, up to two retries; read again to acquire a new lease.
- `inspect`: include controller capability; returns state, agent statuses and persisted events, without capabilities or leases.

Test interruption with `faultMode:true` (2.5 second lease). The normal lease is 45 seconds; requests can wait up to 55 seconds. Store hashes scoped tokens (256 bits of randomness) rather than plaintext. Workspace and token TTL is 24 hours, with opportunistic expiry pruning. Capabilities must be treated as secrets; no account identity or enterprise tenancy is implemented.

## Model decisions and security

The optional model pathway calls Groq's native tool-calling API using one of two declared functions, with a single validated reason argument; the model cannot modify amounts, tool names, resource scope or state. Provider failure fails closed. Stubbed provider tests do not establish live model availability. Public mode never spends the server's Groq quota. Read-only external catalog is optional and separate. No arbitrary external URL or production business write is supported. Configured proxy IP limits, bounded scenario dimensions and body size bounds are protective demo measures, not a security audit or DDoS guarantee.

## Reproducible evidence

- `npm test` exercises independent HTTP clients, ability isolation, exact outcome replay, durable fenced retry, local SQLite CAS, provider mocks and independent bounded verification.
- `npm run benchmark` exhaustively checks the 18 fixtures/variants and 11,256 raw modeled schedules.
- `npm run benchmark:runtime` generates `web/runtime-benchmark.json` from 108 file-backed SQLite executions of the same order fixture. 1, 4 and 12 isolated concurrent runs; 12 measured per row; fixed 20 ms artificial policy delay. It measures wall-clock per-run p95 and batch runs/second, not production D1 or live model performance.

## Commercial hypothesis

Initial users: engineers deploying support, inventory and procurement agents sharing budgets, orders and stock. Integration would use declared tool-effect contracts and resource invariants in test environments; commercial packaging could be a team SDK/API with usage-based execution and enterprise audit controls. This is a hypothesis, not validated demand or revenue. Next milestones: authenticated staging integration with real tool idempotency, distributed load and fault tests, tenant isolation, threat model and security review, and design partner feedback. General arbitrary workflow recovery and production SLA are not delivered by the sandbox.

## Separate staging service (synthetic only)

The public demo has a fixed private service origin, a scoped server-only service token, and a platform service-access token. No visitor can supply arbitrary destinations, tool effects or these credentials. The guarded CAS commit appends an outbox item in the same write. Calling the independent tool carries a stable delivery ID and exact fixed contract; the tool has a separate ledger with unique delivery and workspace-resource constraints. A lost acknowledgement leaves the outbox pending, and a later user-initiated resume resends the same ID. The service returns the original ledger receipt for identical replay. Delivery attempts are bounded at eight and workspace TTL is 24h; incomplete deliveries need operator review. No distributed atomicity, automatic background dispatcher, or general exactly-once guarantee against arbitrary third-party APIs is claimed.

For local reproduction, run npm test (separate Node tool process restarts and both file-backed SQLite stores are reopened). To run independently, configure STAGING_TOOL_TOKEN as a random 64-hex server secret, start npm run stage:tool on port 3001, and launch Interlock with the same server-only token and STAGING_TOOL_ORIGIN=http://127.0.0.1:3001. Use a local private environment, never commit keys. Public mode only accepts HTTPS.

## Hosted smoke and voluntary validation
The Developer API live smoke test submits 4 isolated concurrent samples per strategy; export browser RTT and per-request data. It measures the selected deployment when run there, not a sustained production load test. Feedback is voluntary, one per valid completed comparison receipt (hashed), aggregate only; self-selected responses are not verified unique customers. The survey rows expire from aggregates after 30 days and are pruned on subsequent submissions.
