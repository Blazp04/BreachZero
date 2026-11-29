# web — BreachZero web app

The browser front end of BreachZero, a smart-contract security auditor. You can start audit runs (AI agents, scripted or tools-only), watch a run live or replay it from its event log, read the findings, verdict and report, run monitoring sessions (sandbox drill or watching a contract over RPC) with alerts and response plans, and check the toolchain status. The contract firewall has its own section: what its five layers are, a drill that plays them on a throwaway chain (live, then replayable), a live deployment's guards and services when one is attached, and, on every audit, the guard written for the audited contract with what replaying the audit's exploit tests against it measured. The Fund marketplace adds community-funded audit requests on an on-chain escrow: donate or sponsor with a wallet, a private controller dashboard for the project, and a public registry of disclosed findings per contract.

## Stack
React 19 + TypeScript, Vite 8, React Router 7 (`BrowserRouter`), Tailwind CSS 4 (`@tailwindcss/vite`, theme in `src/index.css` `@theme`), `motion` for animation, `lucide-react` icons, Fontsource fonts (Inter, Bricolage Grotesque, JetBrains Mono). Wallet and sign-in: `wagmi` + `viem` + `@rainbow-me/rainbowkit` (with `@tanstack/react-query`), loaded lazily. No state library: data comes from a small `useApi` hook plus a `useEventFeed` SSE hook.

## Folders (`web/`)
- `src/main.tsx`: mounts `<App/>` in `BrowserRouter`. `src/App.tsx`: start-up `Splash` + `WalletRoot` + `Shell` + routes.
- `src/pages/`: one file per route (Overview, Audits, NewAudit, Run, Monitor, Firewall, Fund, FundNew, FundRequest, Controller, Registry, Settings, NotFound).
- `src/components/`: `Shell` (sidebar nav, wallet slot + AI agents status), `ui.tsx` (Button, Card, Drawer, Empty…), Brand/Shield/Splash, Charts.
- `src/run/`: audit-run views (Stage, Verdict, FindingDetail drawer, Report tab, `Guard.tsx` for the Firewall guard tab).
- `src/monitor/`: monitoring model (event reducer), Story, alert parts and response plan.
- `src/firewall/`: the contract firewall. `types.ts` (wire types of `/api/firewall/*` and of the drill's events), `format.ts` (ETH from wei with BigInt, spans of chain time, error names), `model.ts` (the drill reducer and its selectors: twins, pairs, outcomes), `useDrillFeed.ts` (events in through `useEventFeed`, playback as a prefix of the log), `Home.tsx` (what it is, the drill call, past drills), `Live.tsx` (the attached deployment: service switches, caps, scopes, holds, recent decisions), `DrillSession.tsx` (header, tabs, selection and keys), `Story.tsx` (act track, spine, step detail, twin board), `cards.tsx` (transaction card and one card per service event), `Finale.tsx` (the Results tab), `parts.tsx` (ErrorChip, TwinTag, Tick, Meter, Switch and friends).
- `src/audits/RunsTable.tsx`: the runs table.
- `src/market/`: marketplace views (`RequestsTable` for the Fund list, `RequestTabs` with the stage track and the Overview/Terms/Donors/On-chain tabs of a request, RequestActions, Disclosure, FindingCard, WalletButton, `donate.tsx` with the `useDonate` hook and `DonateSteps`, step runner `steps.tsx`, `open.ts` escrow opening, `parts.tsx` incl. `ChainGate`/`ConnectPrompt`, `status.tsx` pills); `market/controller/` holds the controller dashboard sections (Verification, Pact, Private, FindingDrawer).
- `src/market/view.ts`: shared reading of a request (stage, short phase, amounts, steps, deadlines, tiers) for the Fund pages.
- `src/lib/`: `api.ts` (types, `api.get/post`, `useApi` with HTTP `status`), `market.ts` (marketplace types and helpers), `wallet.tsx` (`WalletRoot`, `useMarket`/`useAuth`/`useWallet`), `walletRuntime.tsx` (lazy wagmi/RainbowKit chunk, SIWE sign-in), `useRunFeed.ts` (`useEventFeed`), `overview.ts`, `run.ts`, `format.ts`.
- `index.html`: adds the `bz-boot` class when the splash should play (once per session via `sessionStorage`).
- `Dockerfile` + `nginx.conf.template`: production image served by nginx.

## Routes
`/`, `/audits`, `/audits/new`, `/audits/:id`, `/monitoring`, `/monitoring/:id`, `/firewall`, `/firewall/:id`, `/fund`, `/fund/new`, `/fund/:id`, `/fund/:id/controller`, `/registry/:target`, `/settings`, `*` (not found). See `screens.json`.

## Firewall screens
- `/firewall` (`firewall/Home.tsx`): one paragraph and three statements on what the firewall is, the five layers from `GET /api/firewall/status`, a glossary line (attestation, hold, scope), "Run the drill" (`POST /api/firewall/drill`, disabled with the server's reason or while one runs), past drills (`GET /api/firewall/sessions`), and the live deployment. Attached: `Live.tsx` polls `live`, `holds`, `decisions`, `pauses` and posts `live/services` from the three switches; a chain that stops answering offers "Check again" (`POST live/attach`). Not attached: a note with the `breachzero firewall dev-chain` command and the `BREACHZERO_FIREWALL_DEPLOYMENT` variable.
- `/firewall/:id` (`firewall/DrillSession.tsx`): one drill. "Story" is the act track, the spine of acts and steps, and the selected step with its transactions and service cards; a step and its counterpart on the other twin are drawn side by side (`TwinBoard`). "Results" (`Finale.tsx`) is the drill's own summary from `firewall.finished`, with "What this run does not show" beside the exploit table. A live drill follows the current step and can be stopped (`POST sessions/:id/stop`); a finished one opens on Results and can be replayed. States: loading, running, replaying, finished, stopped early, a failed step (red banner, red act and step), `firewall.failed`, interrupted, not found.
- `/audits/:id`, tab "Firewall guard" (`run/Guard.tsx`), shown when `report.guard` exists: the measurement sentence and what was measured, the exploit replay table, caveats, how each function is treated, limits with how each was chosen and the relaxations calibration forced, invariants with status, intended-behaviour tests, gas, notes. `refused` and `failed` show the reason. The run's phase track and feed know the `guard` phase (`lib/run.ts`).

## Run in development
Start the API first (`breachzero serve`, which listens on http://127.0.0.1:8787), then run `npm --prefix web run dev` and open http://127.0.0.1:5174. Vite binds `127.0.0.1` with `strictPort` and takes the port from `PORT`.

## Talking to the backend
All calls use relative `/api/...` paths (`src/lib/api.ts`). In dev, `vite.config.ts` proxies `/api` to `BREACHZERO_API` (default `http://127.0.0.1:8787`), event streams included. The backend is the Python FastAPI app in the project root (`src/breachzero/server/app.py`); the marketplace and sign-in routes (`/api/market/*`, `/api/auth/*`) come from `src/breachzero/marketplace/api.py`. `WalletRoot` loads `/api/market/config` (chain, escrow, tokens, fixtures) and `/api/auth/me` on start; sign-in is Sign-In with Ethereum, and the session lives in an HttpOnly cookie. Without a configured chain the marketplace pages show the chain gate and the rest of the app works as before. Live views read `<base>/events` for history, then tail `<base>/stream?after=<seq>` over server-sent events. Report downloads link straight to `/api/runs/:id/report.{html,md,json}`.

## Conventions
- Pages are default exports in `src/pages/`; shared UI comes from `components/ui.tsx`, and classes are combined with `cx`.
- Lists are polled with `useApi(path, intervalMs)`; data stays visible while it refreshes.
- One reducer drives the live, final and replay views of a run or session (`lib/run.ts`, `monitor/model.ts`, `firewall/model.ts`). The drill keeps its own replay pace (`firewall/useDrillFeed.ts`): it rests on every result so a step can be read by an audience.
- Wei amounts stay strings and are formatted with BigInt (`firewall/format.ts`); never pass them through Number.
- Firewall copy says what was blocked or measured in a run and what it does not show. It never says a contract is secure or safe.
- Colour roles in the firewall views: lime (`brand`) marks the guard acting (the named error it reverted with), red (`bad`) a loss or a step that did not go as expected. Every such mark carries a word or an icon as well.
- Design tokens live as Tailwind `@theme` variables (`--color-*`, `--font-*`, `--radius-*`); see `tokens.json`.
