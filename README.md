<p align="center"><img src="web/public/logo-animated.svg" width="120" alt="BreachZero"></p>

# BreachZero — autonomous smart-contract security platform

BreachZero audits a smart contract **before it is deployed** by letting an AI audit agent attack it inside
an isolated sandbox. Every claimed vulnerability must come with a reproducible proof (a security
regression test the harness re-runs itself). A separate AI remediation agent then fixes the contract.
The fixed version is redeployed to a fresh sandbox and attacked again, and the loop repeats until
explicit acceptance criteria pass. After deployment, a read-only monitor watches on-chain activity
and raises evidence-backed alerts.

BreachZero **never claims a contract is secure**. Every report lists the tests performed, the findings,
the limitations and the remaining risks.

```
                         ┌──────────────────────── isolated sandbox ─────────────────────────┐
 contract.sol ──►  build │  Foundry workspace (ffi off, no RPC endpoints)   Anvil 127.0.0.1:31337 │
 functional tests        │        ▲                                                ▲          │
                         │        │ Slither · Mythril · Echidna · Medusa · forge   │ cast      │
                         │   ┌────┴──────────────┐   evidence    ┌─────────────────┴──┐        │
                         │   │  Audit agent      │──────────────►│ Harness re-runs    │        │
                         │   │  (Claude)         │  regression   │ every test itself, │        │
                         │   └───────────────────┘  tests        │ scores criteria    │        │
                         │            ▲                          └─────────┬──────────┘        │
                         │            │ re-audit v(n+1)                    │ report v(n)       │
                         │   ┌────────┴──────────┐                         ▼                   │
                         │   │ Remediation agent │◄──────── findings + failing tests           │
                         │   │ (Claude, src only)│                                             │
                         │   └───────────────────┘                                             │
                         └─────────────────────────────────────────────────────────────────────┘
                                   │ accepted / not accepted + report.{html,md,json}
                                   ▼
 deployed contract ──► breachzero monitor (read-only) ──► detectors ──► alerts (console / JSONL / webhook / AI triage)
                                                              └──► breachzero respond (authorization-gated)
```

**Stack:** Python · Typer CLI · FastAPI · PostgreSQL (SQLite locally) · web3.py · Claude (Anthropic API) ·
Foundry, Slither, Mythril, Echidna, Medusa · React 19 + Vite + Tailwind + Motion

## Requirements

- Python 3.11+ and [uv](https://docs.astral.sh/uv/)
- Foundry, Echidna, Medusa, solc-select, Slither and Mythril (install commands below)
- Node.js 20.19+ or 22.12+ for the web app (needed by Vite)
- Optional: Anthropic credentials for the AI agents. The tools-only and scripted-playbook modes need none.

## Quick start

```bash
brew install foundry echidna medusa solc-select     # forge, anvil, cast, echidna, medusa
uv tool install slither-analyzer --python 3.12
uv tool install mythril --python 3.11 --with "setuptools<70"
uv venv --python 3.12 && uv pip install -e ".[dev]"
```

```bash
.venv/bin/breachzero tools
```

Full AI audit with remediation loop (needs Anthropic credentials: `ANTHROPIC_API_KEY`, or an `ant auth login` profile):

```bash
.venv/bin/breachzero audit examples/contracts/CommunityVault.sol --tests examples/tests/CommunityVault.functional.t.sol --acceptance config/acceptance.yaml
```

Tools-only baseline (no AI, no remediation):

```bash
.venv/bin/breachzero audit examples/contracts/CommunityVault.sol --tests examples/tests/CommunityVault.functional.t.sol --no-ai
```

Monitoring walkthrough on a local chain (normal traffic, then suspicious patterns):

```bash
.venv/bin/python examples/monitor_demo.py
```

Monitor a deployed contract:

```bash
.venv/bin/breachzero monitor --rpc "$RPC_URL" --contract 0xYourContract --config config/monitor.example.yaml
```

## Web app

The same pipeline, monitor and reports are available as a web app (React front end, FastAPI back end).

```bash
npm --prefix web install && npm --prefix web run build
```

```bash
.venv/bin/breachzero serve
```

Then open http://127.0.0.1:8787.

| Page | What it does |
|---|---|
| **Overview** | Where each contract stands: criteria met, open findings, urgent alerts, and what needs attention. |
| **Audits → New audit** | Pick a sample or upload Solidity files, choose who does the work and how deep, start. |
| **Audit run** | Live view of the run. The contract sits inside the sandbox boundary; tools and agents send a beam inward while they work on it; the ring is the acceptance criteria; the dots are findings (red while confirmed, green once the same test passes on a fix). Finished runs can be replayed, and show the diff, the checks that ran, limitations and residual risks. |
| **Protection** | Monitoring and the firewall in one place, each contract laid out like a monitoring session. A watched contract streams its alerts, each with its evidence and a dry-run response plan; a guarded contract of an attached deployment streams what the screener, the verdict service and the guardian decided, including what the guardian did with each of the monitor's alerts. Watch a contract, or run the monitor drill (no guard) or the firewall drill (with one). |
| **Settings** | Toolchain status, AI credentials status, acceptance criteria, guardrails. |

Three ways to run an audit from the app:

- **AI agents**: the full loop with Claude. Needs `ANTHROPIC_API_KEY` in the environment of `breachzero serve`.
- **Scripted playbook**: for the CommunityVault sample only. The agents' decisions come from a playbook
  written in advance (`src/breachzero/agents/scripted.py`, `examples/playbooks/`). Everything the harness does with
  them is real: policy checks, builds, sandbox deployments, Slither, Mythril, Foundry, Echidna, Medusa and the
  re-run of every regression test. Reports from these runs say so under Limitations. No API key needed.
- **Tools only**: static analysis, symbolic execution and your tests. Results are listed as suspected.

**Demo mode.** The switch at the bottom of the sidebar picks which records every page shows. On: the demo, with the
sample contracts and their scripted playbook, the monitor and firewall drills, the firewall's development chain and
the marketplace fixtures. Off (the default): production only, with uploaded contracts, watches of real chains, a
firewall deployment on a live chain and audit requests for real repositories; the samples, the playbook and the
drills are not offered. The browser remembers the switch and sends it as the `X-BreachZero-Mode: demo|live` header;
the server sorts its records by it and stamps whatever is started with the mode it was started in
(`src/breachzero/server/mode.py`). A call without the header (CLI, scripts) sees everything. `?demo=on` or
`?demo=off` in any address sets the switch.

How it is wired: the pipeline, agents, tool adapters and monitor call `breachzero.events.emit()`; with no
listener (plain CLI use) that is a no-op. The server records the events of each run in the database
(with a copy in `runs/<id>/events.jsonl`) and streams them to the browser over server-sent events
(`/api/runs/<id>/stream`). The live view, the final state and the replay are all the same reducer over
that log. Response actions are never executed from the web app: it only prints the plan and the
`breachzero respond` command.

The server has no authentication and binds to 127.0.0.1. Put it behind your own auth before exposing it.

For front-end development run `breachzero serve` and, in a second terminal, `npm --prefix web run dev`
(Vite on port 5174, proxying `/api`).

Each audit run writes `runs/<id>/report.html`, `report.md`, `report.json`, the immutable source
snapshot of every version (`versions/v0..vN`), all tests and harnesses, and full agent transcripts.
`runs/` is not committed (it grows by roughly 50 MB per audit); the folder is created on the first run.

**Storage.** The web app keeps its records in a database: audit runs (status, result, report, tool
findings, uploaded sources), monitoring sessions, the event log of every run and session, and alerts.
It is PostgreSQL when `DATABASE_URL` is set (production) and a SQLite file otherwise
(`runs/breachzero.db`, or `BREACHZERO_DB`), so local use needs no database server. The run folder stays
the run's evidence bundle (workspace, versions, transcripts, rendered reports, plus `meta.json`,
`events.jsonl` and `alerts.jsonl`). Runs that exist only on disk (made by the CLI, or from before the
database) are imported automatically, and runs a restart cut off are recorded as failed.
`GET /api/health` checks the database.

## Community audit marketplace

A community can fund the audit of a contract. Money sits in the `AuditEscrow` contract; the
project's verified controller approves the scope; the finding agent analyses each finding, prepares
a verification scenario for the ZK prover, proposes a fix and tests it in isolation; the report is
delivered as on-chain commitments and published only when the disclosure policy allows it.

```bash
# 1. a chain with the contracts: the shared local environment (docs/local-blockchain.md) ...
scripts/local/chain.sh start && scripts/local/deploy.sh
#    ... or a private one on :8546 that leaves the shared chain alone
.venv/bin/breachzero market dev-chain

# 2. the app (scripted provider: no model key needed; see .env.example for a real provider)
BREACHZERO_DEPLOYMENT=runs/market/dev/31337.json AI_PROVIDER=scripted \
  BREACHZERO_MARKET_PIPELINE=none .venv/bin/breachzero serve --port 8788

# 3. the whole flow through the HTTP API, leaving three requests in different phases
.venv/bin/python examples/market/seed_demo.py --api http://127.0.0.1:8788

.venv/bin/breachzero market status      # chain, escrow, prover and model in use
```

The model behind the agent is configuration, not code: `AI_BASE_URL`, `AI_API_KEY` and `AI_MODEL`
select any OpenAI-compatible endpoint (OpenRouter, DeepSeek, OpenAI, a local server), and
`AI_PROVIDER=anthropic` selects the Anthropic adapter. The proving system (`zk/`, `bzprove`) and
the contracts (`contracts/`) are separate components; the backend talks to them through the CLI and
the deployment manifest only.

| | |
|---|---|
| Agent, tools, workflow | [docs/ai-agent.md](docs/ai-agent.md), [docs/agent-tools.md](docs/agent-tools.md), [docs/audit-workflow.md](docs/audit-workflow.md), [docs/remediation-workflow.md](docs/remediation-workflow.md) |
| Model providers | [docs/llm-providers.md](docs/llm-providers.md) |
| Marketplace, sign-in, disclosure | [docs/marketplace.md](docs/marketplace.md), [docs/authentication.md](docs/authentication.md), [docs/disclosure-policy.md](docs/disclosure-policy.md) |
| Architecture, front end, running it | [docs/backend-architecture.md](docs/backend-architecture.md), [docs/frontend.md](docs/frontend.md), [docs/local-development.md](docs/local-development.md) |

A proof produced in mock mode is a demonstration for local integration. It is labelled as such
everywhere it appears and is never presented as a Groth16 proof.

## How an audit works

| Step | What happens |
|---|---|
| 1. Sandbox | A fresh Foundry workspace per run (`runs/<id>/workspace`) with FFI disabled, no RPC endpoints and read-only file cheatcodes. Credentials and RPC variables are removed from the tool environment. A fresh Anvil node is started on `127.0.0.1` with chain id 31337 for every iteration. |
| 2. Baseline | Build, deploy to the sandbox, run the functional tests, Slither and Mythril. High/Medium tool results become *tool findings* that must be triaged. |
| 3. Audit agent | Claude (`claude-opus-5-5`, adaptive thinking) reads the code and tool output, works through access control, reentrancy, external calls, state/accounting, economic and business logic, and cross-function or multi-transaction interactions. It writes security regression tests and property harnesses and runs Foundry, Echidna, Medusa and cast against the sandbox. |
| 4. Evidence | `record_finding` makes the **harness** re-run the agent's regression test. A finding counts as *confirmed* only if that test fails on the audited version. Otherwise it is recorded as *unreproduced* and the agent is told why. |
| 5. Remediation agent | A separate agent gets the report and the sources, and may edit **only `src/`**. It cannot touch any test, so it cannot make a test pass by weakening it. It must keep the functional tests passing. |
| 6. Re-deploy and re-test | The new version is snapshotted, redeployed to a fresh Anvil node and put through every test again: all regression tests from every earlier iteration, functional tests, fuzz campaigns, Slither and Mythril. The audit agent then re-audits the diff and looks for bypasses and new issues. |
| 7. Acceptance | The loop ends when all criteria pass or `max_iterations` is reached. |

**Regression-test convention.** Each security test asserts the *safe* behaviour ("an outsider cannot
change the fee recipient"), so it fails while the bug exists and passes once it is fixed. The same test
is the evidence for the bug now and the acceptance test for the fix later. When a fix is already in
place, the harness checks the test against the immutable snapshot where the bug was found (it must
fail there and pass on the current version).

**Acceptance criteria** (`config/acceptance.yaml`). All of these must pass:

- the sources compile, and the contracts deploy to the sandbox;
- every functional (intended-behaviour) test passes;
- every security regression test passes;
- at least one property or invariant campaign ran (Echidna, Medusa or Foundry invariants) with no violation;
- no confirmed, suspected or unreproduced finding remains at or above `block_on_severity`;
- every High/Medium Slither or Mythril result is triaged (linked to a finding, or dismissed with a written reason);
- a fresh AI re-audit of the exact final version recorded no new open findings.

## Tool evaluation

Measured on `examples/contracts/CommunityVault.sol`, which has four planted issues: reentrancy in
`withdraw`, an unprotected `setFeeRecipient`, `tx.origin` authentication in `transferOwnership`, and
a fee transfer that can make `withdraw` revert. Apple Silicon.

| Tool | Role in BreachZero | Result on the sample | Strengths | Limits |
|---|---|---|---|---|
| **Foundry** (forge, anvil, cast 1.10) | Backbone: compile, unit/fuzz/invariant tests, security regression tests, sandbox chain, deployment, state inspection | Builds in under 1s once warm; runs every test and harness | Fast and deterministic; cheatcodes for actors and time; tests double as executable evidence; `--fork-url` against the local Anvil node | Cheatcodes such as `ffi`, `env`, `rpc`, forking and file writes can escape a sandbox. BreachZero disables FFI and statically rejects them in agent-written code. |
| **Slither** 0.11.6 | Baseline static analysis; findings feed agent triage | 8s: reentrancy-eth (High) and tx-origin (Medium), plus 6 Low | Very fast, broad detector set, good triage hints | **Missed the unprotected `setFeeRecipient`** (only a Low zero-address check). Cannot judge intent or business logic. |
| **Mythril** 0.24.8 | Symbolic execution over the exact compiled bytecode | 64s (2-tx depth): SWC-115 tx.origin and SWC-107 call to a user-supplied address | Finds concrete transaction sequences; no source or remapping issues in bytecode mode | Slow; depth- and time-bounded; did not report the reentrancy within the budget; names fall back to selectors without an ABI |
| **Echidna** 2.4 | Property fuzzing of agent-written `echidna_*` invariants | NameRegistry harness: invariant broken on v0, held on v1 (10s each) | Mature shrinking; readable counterexamples | Only as good as the properties; single-target harness design |
| **Medusa** 1.5.1 | Parallel property and assertion fuzzing on the same harnesses | Same results as Echidna on v0 and v1 | Multi-worker, fast; shares the harness convention | Crashes with coverage disabled (BreachZero enables it). Newer and less battle-tested. |
| **ARTEX** | Reference for agent orchestration only. Not installed, not vendored. | n/a | A multi-agent LLM pentest framework (published mid-2026): a controller breaks an objective into steps, agents run tools and adapt, humans step in at decision points. BreachZero copies that controller, tool and adapt shape, with code-enforced scope. | It targets web and cloud infrastructure and knows nothing about EVM semantics. Its author made it closed source on 8 Oct 2026 after it showed up in real intrusions, and forks plus **backdoored Docker images** circulate, so it is a supply-chain risk. EVM-specific tools are required for the actual assessment. |

A second sample, `examples/contracts/YieldPool.sol`, has two economic and business-logic flaws:
topping up a stake earns rewards retroactively on the new capital, and rewards are paid from the
pooled balance, so claims can consume other stakers' principal. Slither reported reentrancy-eth,
incorrect-equality and timestamp use; Mythril reported only timestamp dependence. **Neither tool
detected either flaw.** Finding them takes reasoning about intent and accounting invariants, which is
the audit agent's job.

Takeaway: no single tool covers the space. Static analysis is fast but misses intent; symbolic
execution is precise but bounded; fuzzing is only as good as its properties. The AI agent's job is to
connect them: triage tool output, write the properties and regression tests the tools need, and cover
the business-logic and access-control gaps they miss, while the harness keeps every claim honest by
re-running it.

## Monitoring

`breachzero monitor` polls blocks over JSON-RPC. For each transaction that touches a watched contract
(directly, via its logs, or via internal calls when `trace_all_txs` is on), it collects the receipt,
events, a `debug_traceTransaction` call tree (when the node supports it), balance and token flows,
and per-block probes of sensitive state.

| Detector | Signal | Example severity |
|---|---|---|
| `privileged_event` | OwnershipTransferred, RoleGranted/Revoked, Upgraded, AdminChanged, Paused, ... | critical if the actor or new party is not a trusted admin |
| `privileged_call` | admin-function selector called by an untrusted sender | critical if it succeeded, medium if it reverted (probing) |
| `state_change` | owner/admin/implementation slots or configured view probes changed | critical for ownership/implementation |
| `value_outflow` / `token_outflow` | ETH/ERC-20 leaving above a % of balance, an absolute amount, or a z-score over the rolling baseline | critical at 50% of TVL or more |
| `reentrancy_pattern` | call tree re-enters the watched contract while it is still on the stack | critical with net outflow, otherwise high |
| `flash_loan` | Aave, Balancer or Uniswap V3 flash-loan events in the same tx | high |
| `fresh_contract_caller` | direct caller contract deployed within N blocks | medium |
| `failed_tx_burst` | N reverted txs from one sender within a window | medium |
| `correlated_sequence` | three or more distinct detectors fire for one sender in a window | critical |
| `attack_contract_deployed` | a new contract from an untrusted deployer embeds the watched contract's address (a precursor, not proof) | high with a flash-loan callback, otherwise medium |
| `outflow_burst` | several outflows within a window add up to a share of the balance at the window's start | critical |

Each alert includes the affected contract, transactions, block, suspected behaviour, evidence (events,
call paths, deltas, before/after state), a risk score, a risk assessment and recommended actions.
Alerts go to the console, a JSONL file, an optional webhook, and optional Claude triage (`--llm-triage`,
structured output). On the demo chain, all scripted suspicious behaviours were detected, and the
attacker's sequence was escalated to a correlated critical alert.

## Contract firewall

Monitoring reports a drain after it happened. The firewall decides **before money moves**: a guard
inside the protected contract (`contracts/src/firewall/BreachZeroGuard.sol`) measures every call
that moves assets, and three off-chain services can delay or block a call but cannot move funds or
freeze an exit.

| Layer | What it does |
|---|---|
| 1. Audit to guard spec | every audit run ends by writing the guard for the audited contract and replaying the run's exploit tests against it |
| 2. On-chain guard | reentrancy lock, outflow caps, same-block round trip ban, the protocol's own invariants |
| 3. Attestation | a large or administrative call needs a signed, single-use permission from a screener that simulated that exact call |
| 4. Hold and verdict | a very large exit waits in the contract; a verdict approves or cancels it once; after the delay anyone pays it out |
| 5. Monitor and scoped pause | the monitor pauses one scope for a bounded time |

```bash
cd contracts && forge build && cd ..
.venv/bin/breachzero firewall drill      # all five layers on a throwaway chain, exploits against both twins
.venv/bin/breachzero firewall extras     # later-phase pieces: EIP-3668, audit record, CRE reports (mock), proxy retrofit, quorum
.venv/bin/breachzero firewall dev-chain  # a private chain on :8556 for the web app's live panel
```

In the web app: **Protection** in the sidebar, and a **Firewall guard** tab on every audit. It runs on
a local chain with demonstration contracts and says which exploit attempts were blocked in a run,
never that a contract is free of defects. Start at [docs/firewall.md](docs/firewall.md).

## Guardrails (enforced in code, not by prompt)

- **Sandbox-only testing.** Every deploy, `cast` call and fork must target a loopback RPC whose chain
  id is in the sandbox allow-list (31337), and this is checked before each action. `cast` subcommands
  and RPC methods are allow-listed.
- **Agent-written Solidity is scanned** before it reaches disk. `vm.ffi`, `env*`, `rpc`, fork
  cheatcodes, `broadcast`, file I/O, `prompt*` and URLs are rejected. FFI is also disabled in
  `foundry.toml` and in the environment.
- **Writes are confined.** The auditor may write only under `test/security/` and `test/fuzz/`, and
  cannot overwrite evidence from earlier iterations. The remediator may write only under `src/`. Path
  traversal is rejected.
- **Credentials are stripped** from tool environments (RPC URLs, private keys, mnemonics, API keys).
- **Live actions need explicit authorization.** `breachzero respond` is a dry run by default. On any
  non-sandbox chain it needs `--execute`, plus an unexpired authorization file naming the chain,
  contract and action (`config/authorization.example.yaml`), plus a typed operator confirmation. There
  is no flag that skips the confirmation. The monitor itself never sends transactions.
- **Honest verdicts.** Acceptance wording says "criteria met", never "secure". Limitations and residual
  risks are always included, and model refusals or early stops are recorded as limitations.

## Project layout

```
src/breachzero/
  policy.py            scope rules, cheatcode guard, live-action authorization
  pipeline.py          audit → evidence → remediate → redeploy → retest loop, acceptance criteria
  events.py            progress events (no-op without a listener)
  report.py            HTML / Markdown / JSON reports
  agents/llm.py        Claude agent harness (streaming, schema validation, refusal fallback, budgets, transcripts)
  agents/toolbox.py    tool surface for the agents + independent evidence verification
  agents/prompts.py    audit and remediation agent instructions
  agents/scripted.py   scripted playbook client (stand-in for the model, CommunityVault sample)
  sandbox/             per-run Foundry workspace, Anvil lifecycle
  tools/               Foundry, Slither, Mythril, Echidna, Medusa adapters
  monitor/             watcher, detectors, alert sinks, AI triage, drill, authorization-gated responder
  firewall/            contract firewall: screener, verdict service, guardian, guard spec, drill (docs/firewall.md)
  server/              HTTP API for the web app: audit runs, monitoring sessions, event streams
  store.py             database for the web app (PostgreSQL or SQLite): runs, sessions, events, alerts
web/                   React app (Vite, Tailwind, Motion): overview, audits, live run view, monitoring, settings
examples/              deliberately vulnerable demo contracts, functional tests, playbook files, monitor walkthrough
config/                acceptance criteria, monitor rules, authorization template
tests/                 policy, detector, web-app plumbing and full-loop tests (a scripted LLM stands in for Claude)
vendor/                forge-std, OpenZeppelin Contracts v5.4.0 (sources only)
runs/                  audit and monitor output, created on demand (not committed)
contracts/             community audit escrow, SP1 verifiers, the demo fixture and the firewall guard (Foundry project)
zk/                    SP1 guest, statement library and the `bzprove` proof CLI (Rust workspace)
scripts/local/         local Anvil chain: start, deploy, seed, end-to-end demo
docs/                  ZK proof infrastructure, local blockchain and escrow documentation
```

The ZK proof pipeline and the community escrow have their own toolchain, tests and one-command
local demo. Start at [docs/README.md](docs/README.md).

```bash
.venv/bin/pytest -q
```

The database tests also run against PostgreSQL when given an empty, disposable database:

```bash
BREACHZERO_TEST_DATABASE_URL=postgresql://bz:bz@127.0.0.1:5432/bz .venv/bin/pytest -q tests/test_store.py
```

## Limitations

- Isolation relies on Foundry configuration, static cheatcode scanning, environment stripping and the
  loopback/chain-id checks. For hostile inputs, also run BreachZero inside a container with networking
  limited to the Anvil port.
- Analysis is bounded by time budgets, fuzzing depth, symbolic execution depth and the quality of the
  properties written. Economic attacks that depend on live liquidity, oracles or MEV are modelled only
  as far as the tests model them. No formal verification is performed.
- Monitoring uses HTTP polling. Trace-based detectors need `debug_traceTransaction`, which many public
  RPC providers do not expose (BreachZero degrades gracefully). Token-percentage checks need historical state.
