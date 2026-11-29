# BreachZero — studio map

Paths are relative to this project root (`spi_hackathon/`, a sub-folder of the `kave` git repository).
Per-app detail: `web/.studio/map.md` (web), `pitch/.studio/map.md` (pitch). The `backend` app lives at the
project root and shares this `.studio/` folder, so its stack, folder map and entry points are covered here.
Architecture: `.studio/architecture.json`.

## What it is
Autonomous smart-contract security platform, three products on one backend:
- **Operator console** — an AI audit agent (Claude) attacks a Solidity contract in an isolated Foundry/Anvil sandbox;
  every finding must be backed by a regression test the harness re-runs. A remediation agent edits only `src/` of the
  workspace; the fixed version is redeployed and re-attacked until `config/acceptance.yaml` passes. A read-only
  on-chain monitor raises alerts after deployment. Run modes: `ai`, `scripted` (canned playbooks), `tools` (no AI).
  Reports never claim a contract is secure.
- **Community audits (marketplace)** — donors fund an on-chain escrow (`contracts/AuditEscrow`), the scope is fixed
  in a signed "pact", the finding agent proves each finding with an SP1 ZK proof (`zk/`, `bzprove` CLI) without
  disclosing it, the verified project controller gets the private report, and payouts follow the pact's tiers.
  Wired into the HTTP API (`/api/auth`, `/api/market`), the CLI (`breachzero market`) and the web app (`/fund`, `/registry`).
  Docs: `docs/README.md`.
- **Contract firewall** — each audit also yields a guard spec; the on-chain `BreachZeroGuard` enforces caps, signed
  attestations, holds and scoped pauses, and three services (screener, hold verdicts, guardian) can block or delay but
  never move funds. Shown in the web app's Protection section next to monitoring. Docs: `docs/firewall.md`.

## Apps
| slug | role | stack | folder | dev | URL |
|---|---|---|---|---|---|
| `backend` | backend | Python 3.11+, Typer, FastAPI + uvicorn, web3.py, siwe, Anthropic SDK, httpx, psycopg, cryptography | `./` (`src/breachzero/`) | `.venv/bin/breachzero serve` | http://127.0.0.1:8787 (CLI default `--port 8787`) |
| `web` | web | React 19, React Router 7, Vite 8, Tailwind CSS 4, Motion, wagmi 2 + RainbowKit + viem | `web/` | `npm --prefix web run dev` | http://127.0.0.1:5174 (`PORT` overrides) |
| `pitch` | presentation | static HTML deck; Remotion 4 film (`pitch/video`) | `pitch/` (untracked) | `npm --prefix pitch/video run studio` | — |

Note: the studio lists the backend at `localhost:8000`, but the code (`cli.py`, `Dockerfile`, `web/vite.config.ts`) uses 8787.

## How the apps talk
- **web → backend**: same-origin `fetch` on `/api/*` (`web/src/lib/api.ts`, `useApi`; marketplace types in
  `web/src/lib/market.ts`) and SSE via `EventSource` on `/api/runs/{id}/stream`, `/api/monitor/sessions/{id}/stream`,
  `/api/firewall/sessions/{id}/stream` plus `/events` history (`web/src/lib/useRunFeed.ts`, `web/src/firewall/useDrillFeed.ts`).
  The Protection section (`/protection/*`, `web/src/protection/`) polls `/api/firewall/status|live|decisions|holds|pauses`
  for a guarded contract and lists monitoring sessions and firewall drills side by side. Wallet sign-in is SIWE against `/api/auth/*`, session in the
  HttpOnly `bz_session` cookie (`web/src/lib/wallet.tsx`, `walletRuntime.tsx`).
  Dev: Vite proxies `/api` to `BREACHZERO_API` (default `http://127.0.0.1:8787`, `web/vite.config.ts`).
  Production: `breachzero serve` serves `web/dist` itself, or `web/Dockerfile` (nginx, `web/nginx.conf.template`)
  proxies `/api` to `$API_UPSTREAM` (default `http://breachzero-api:8787`).
- **web → chain**: wagmi sends escrow transactions (`createRequest`, donations, `registerPact`, refunds…) straight to
  the RPC URL and escrow address from `GET /api/market/config`; local dev accounts use a mock connector that forwards
  signing to the Anvil node (no keys in the browser).
- **pitch → web**: `pitch/video/rec/record.mjs` drives Chrome over CDP against `APP_URL` (default
  `http://127.0.0.1:8787`, the backend serving the built web app) to record screen clips.
- No queues or shared packages; API types are hand-written on the web side. Contract ABI comes from the Foundry
  artifact via `/api/market/config`; `marketplace/models.py` mirrors `zk/lib/src/request.rs` and
  `marketplace/prooftypes.py` mirrors `contracts/src/libraries/ProofTypes.sol`.

## Data and external services
- **Database**: PostgreSQL when `DATABASE_URL` is set (psycopg pool, `BREACHZERO_DB_POOL`), else SQLite
  `runs/breachzero.db` (`BREACHZERO_DB` overrides) — `src/breachzero/store.py`. Marketplace rows live in `market_docs`
  (`marketplace/db.py`); the `secret` column is Fernet-encrypted (`BREACHZERO_VAULT_KEY`; dev generates a key file,
  `BREACHZERO_ENV=production` refuses to start without it). Background jobs log to the shared `events` table.
- **Files**: `runs/<id>/` workspaces, versions, `events.jsonl`, reports; `runs/market/` marketplace work (git-ignored).
- **Anthropic API**: classic audit/remediation agents (`agents/llm.py`) and opt-in alert triage (`monitor/triage.py`,
  CLI `--llm-triage`); `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN`.
- **Finding-agent AI** (`llm/`, used by `aiagent/`): `AI_PROVIDER` `openai-compatible` (default; OpenRouter, DeepSeek,
  OpenAI, local) | `anthropic` | `scripted` (no key), with `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` (`.env.example`).
  `aiagent/policy.py` limits what a hosted model sees (`AI_SEND_SOURCE_CONTEXT`, `AI_SEND_EXPLOIT_CONTEXT` + controller consent).
- **bzprove** (`zk/target/release/bzprove`, `BZPROVE_BIN`, `BREACHZERO_PROOF_MODE`): run only by
  `marketplace/zkprove.py` as a subprocess; results re-checked by `prooftypes.py`.
- **Escrow chain**: local Anvil `127.0.0.1:8545`, chain 31337 (`scripts/local/env.sh`); addresses from
  `contracts/deployments/31337.json` (`BREACHZERO_DEPLOYMENT`); other chains only via `BREACHZERO_CHAINS`; operator key
  `BREACHZERO_OPERATOR_KEY` off the dev chain. `breachzero market dev-chain` starts a private one on :8546.
- **EVM RPC (console)**: sandbox Anvil (chain 31337) or a live RPC for read-only monitoring; the CLI responder signs
  only with authorization config + `BREACHZERO_RESPONDER_KEY`.
- **GitHub/GitLab** (only with `BREACHZERO_ALLOW_GIT=true`): controller proof file `.breachzero.json`, repo fetch at a
  pinned commit. **Sourcify** (`BREACHZERO_SOURCIFY=true`): supporting evidence. **EAS** (`BREACHZERO_EAS_ENABLED=true`):
  public attestations of disclosed findings; otherwise stored locally.
- **Security binaries**: forge/anvil/cast, Slither, Mythril, Echidna, Medusa (`tools/`); `vendor/` has forge-std + OpenZeppelin.
- **Alert webhook**: optional sink in `monitor/alerts.py` (CLI `--webhook`).
- **OpenRouter** (pitch only): ElevenLabs TTS and Lyria music for the film, `OPENROUTER_API_KEY`.

## Backend folder map (`src/breachzero/`)
- `cli.py` — CLI (`breachzero = breachzero.cli:app`): `tools`, `audit`, `monitor`, `respond`, `serve`,
  `market vault-key|status|dev-chain`, and `firewall drill|extras|dev-chain|status|attest|holds|finalize|pause|…`.
- `server/mode.py` — Demo mode: the `X-BreachZero-Mode: demo|live` header, and whether a run, monitoring session, drill,
  firewall deployment or marketplace request is demo. List routes return one mode's records; no header returns all.
- `server/` — `app.py` (`create_app()`: console routes under `/api/runs`, `/api/monitor`, `/api/system`; mounts the
  marketplace and the firewall; serves `web/dist`; `BREACHZERO_REQUIRE_AUTH`), `audits.py` (run manager), `monitors.py`,
  `firewall.py` (drill sessions, the live deployment's services), `core.py` (EventLog, SSE).
- `pipeline.py` — audit → remediate → re-test loop (`AuditPipeline`). `agents/` — `llm.py`, `toolbox.py`, `prompts.py`, `scripted.py`.
- `sandbox/` (`workspace.py`, `chain.py`), `tools/` (wrappers; `base.py` strips credentials), `policy.py` (guardrails),
  `monitor/` (watcher, detectors, alerts, triage, drill, responder), `store.py`, `models.py`, `events.py`, `report.py` + `report_assets/`.
- `llm/` — `LLMProvider` + adapters (`anthropic_adapter.py`, `openai_compat.py`, `scripted.py`), `factory.build_provider`, usage ledger.
- `aiagent/` — `FindingAgent` (`workflow.py`, fixed ten stages; `loop.py`, `prompts.py`), `tools.py` (registry),
  `policy.py`, `sources.py`, `remediation.py`, `report.py`, `scripted.py` (demo-vault playbook).
- `marketplace/` — `api.py` (routes), `service.py` (`Marketplace`), `auth.py` + `permissions.py` (SIWE, roles),
  `controller.py`, `pact.py`, `scenario.py`, `zkprove.py` + `prooftypes.py`, `chain.py` + `devchain.py`, `disclosure.py`,
  `reports.py`, `attest.py`, `jobs.py`, `db.py` + `crypto.py`.
- `firewall/` — the contract firewall (five layers, `docs/firewall.md`): `abi.py` (guard artifacts from
  `contracts/out`, `decode_error`), `keys.py` (Anvil dev roles on the sandbox, else `BREACHZERO_FIREWALL_*_KEY`),
  `deploy.py` (demo set, manifest, `DEMO_CONFIG`), `fork.py` (throwaway Anvil fork + the monitor's detectors),
  `attestation.py` + `screener.py` (layer 3), `verdicts.py` (layer 4), `guardian.py` (layer 5), `spec.py` +
  `instrument.py` + `generate.py` (layer 1: the audit pipeline's `guard` phase), `drill.py` (scripted demonstration),
  later-phase pieces `history.py`, `quorum.py`, `ccip.py`, `cre.py`, `audit_record.py`, `retrofit.py`,
  `export_phylax.py`, `extras.py`. Routes in `server/firewall.py` (`/api/firewall/*`), CLI `breachzero firewall`.
- Outside `src/`: `contracts/` (Foundry: `AuditEscrow.sol`, verifiers, demo vault, `Deploy.s.sol`; `src/firewall/`
  holds `IBreachZeroGuard` + `BreachZeroGuard` (the on-chain guard a protected contract inherits), `demo/` twins and
  attack contracts, `extensions/` (proxy retrofit, EIP-3668 lookup, CRE verdict receiver, audit registry); its tests
  run with `FOUNDRY_PROFILE=firewall`), `zk/` (Rust: `lib`,
  `program` SP1 guest, `script` = `bzprove`), `scripts/local/` (Anvil + deploy + seed + demo), `config/`, `examples/`,
  `tests/` (pytest), `docs/`, `Dockerfile` (API image, `serve --host 0.0.0.0 --port 8787`).

## Run in development
```bash
uv venv --python 3.12 && uv pip install -e ".[dev]"
.venv/bin/breachzero serve                              # API (+ built web) on :8787
npm --prefix web install && npm --prefix web run dev    # :5174, proxies /api → :8787
.venv/bin/pytest -q

# community audits (README, docs/development-setup.md)
cd zk && cargo build --release -p bzprove && cd ..
scripts/local/run-all.sh [--mode mock|groth16]          # Anvil :8545 → deploy → seed → demo
.venv/bin/breachzero market dev-chain                   # or: private chain on :8546, prints the serve command

# contract firewall (docs/firewall.md)
cd contracts && forge build && cd ..
.venv/bin/breachzero firewall drill                     # all five layers on a throwaway chain
.venv/bin/breachzero firewall dev-chain                 # private chain on :8556, prints the serve command
```

## Conventions
- Security regression tests assert the *safe* behaviour: they fail while the bug exists and pass once fixed.
- Agent-written Solidity is checked by `policy.check_agent_solidity`; FFI/env/rpc/file cheatcodes are rejected.
- Remediation edits only workspace `src/`, never tests. Tool environments are stripped of credentials.
- The operator console has no auth of its own and binds to loopback; `BREACHZERO_REQUIRE_AUTH=true` puts it behind an
  operator wallet session. Marketplace routes authorize every call (roles derived server-side). The web app never
  executes monitoring response actions (plan only).
- Marketplace: findings stay private until disclosure; public views are constant-shape; money lives in the escrow, never
  mirrored in the database; a proof mode is never substituted (mock stays mock and is labelled); the AI cannot change a
  pact's invariants or tiers; nothing the agent proposes is deployed. See `docs/disclosure-policy.md`.
- Firewall: every role can block or delay, none can move funds; the services send transactions only on the local
  sandbox and only propose elsewhere; the live services attach only when `BREACHZERO_FIREWALL_DEPLOYMENT` names a
  manifest; demo contracts and mocks are labelled as such.
- Run events go to the DB and `runs/<id>/events.jsonl`, streamed via `/events` (history) + `/stream` (SSE).
- Front end: theme tokens only (`web/src/index.css`), data via `useApi`; see `web/.studio/map.md`.
- Comments explain *why*; plain English UI copy.
