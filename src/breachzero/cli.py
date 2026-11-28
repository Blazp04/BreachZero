"""BreachZero command line."""

from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Optional

import typer
from rich.console import Console
from rich.table import Table

app = typer.Typer(add_completion=False, help="BreachZero: sandboxed AI smart-contract auditing, remediation and on-chain monitoring.")
console = Console()


@app.command()
def tools():
    """Show which security tools are installed."""
    from breachzero.tools.base import which

    t = Table("tool", "role", "status")
    rows = [
        ("forge", "compile, unit/fuzz/invariant tests, security regression tests"),
        ("anvil", "local sandbox chain (chain id 31337)"),
        ("cast", "sandbox chain interaction"),
        ("slither", "static analysis"),
        ("myth", "symbolic execution (Mythril)"),
        ("echidna", "property fuzzing"),
        ("medusa", "parallel property fuzzing"),
    ]
    for name, role in rows:
        path = which(name)
        version = ""
        if path:
            try:
                flag = "version" if name == "myth" else "--version"
                version = subprocess.run([path, flag], capture_output=True, text=True, timeout=30).stdout.strip().splitlines()[0][:60]
            except Exception:
                version = "installed"
        t.add_row(name, role, f"[green]{version or 'ok'}[/]" if path else "[red]missing[/]")
    console.print(t)


@app.command()
def audit(
    contracts: list[Path] = typer.Argument(..., exists=True, help="Solidity source file(s) to audit"),
    tests: list[Path] = typer.Option([], "--tests", "-t", exists=True, help="Intended-behaviour Foundry test file(s)"),
    deploy: list[str] = typer.Option([], "--deploy", help="Contract to deploy, e.g. src/Vault.sol:Vault (default: all zero-arg contracts)"),
    ctor_args: list[str] = typer.Option([], "--ctor-arg", help="Constructor argument for the (single) --deploy contract"),
    acceptance: Optional[Path] = typer.Option(None, "--acceptance", "-a", exists=True, help="Acceptance criteria YAML"),
    max_iterations: Optional[int] = typer.Option(None, "--max-iterations", help="Max remediation rounds"),
    no_ai: bool = typer.Option(False, "--no-ai", help="Run only the automated tools (no agents)"),
    model: str = typer.Option("claude-opus-5-5", help="Claude model for the agents"),
    effort: str = typer.Option("high", help="Agent effort: low|medium|high|xhigh|max"),
    audit_turns: int = typer.Option(45, help="Turn budget for each audit pass"),
    fix_turns: int = typer.Option(30, help="Turn budget for each remediation pass"),
):
    """Audit contracts in an isolated sandbox, remediate, and re-test until acceptance criteria are met."""
    from breachzero.pipeline import AuditConfig, AuditPipeline, DeploySpec

    acc = AuditConfig.load_acceptance(acceptance)
    if max_iterations is not None:
        acc["max_iterations"] = max_iterations
    specs = [DeploySpec(d, list(ctor_args) if len(deploy) == 1 else []) for d in deploy]
    cfg = AuditConfig(contracts=[c.resolve() for c in contracts], functional_tests=[t.resolve() for t in tests],
                      deploy=specs, use_ai=not no_ai, model=model, effort=effort, audit_turns=audit_turns,
                      fix_turns=fix_turns, acceptance=acc)
    report = AuditPipeline(cfg).run()
    raise typer.Exit(code=0 if report.accepted else 2)


@app.command()
def monitor(
    rpc: str = typer.Option(..., help="RPC endpoint (read-only access is enough)"),
    contracts: list[str] = typer.Option(..., "--contract", "-c", help="Contract address to watch"),
    config: Optional[Path] = typer.Option(None, "--config", exists=True, help="Monitor rules YAML"),
    from_block: Optional[int] = typer.Option(None, help="Start block (default: latest)"),
    poll: float = typer.Option(2.0, help="Polling interval in seconds"),
    alerts_file: Path = typer.Option(Path("alerts.jsonl"), help="Where to append alerts (JSONL)"),
    webhook: Optional[str] = typer.Option(None, help="Optional webhook URL for alerts (Slack-compatible JSON)"),
    llm_triage: bool = typer.Option(False, help="Ask Claude to assess each alert"),
    authorization: Optional[Path] = typer.Option(None, exists=True, help="Authorization file for live response actions"),
    max_blocks: Optional[int] = typer.Option(None, help="Stop after this many blocks (testing)"),
):
    """Continuously watch deployed contracts and raise alerts on suspicious activity."""
    from breachzero.monitor.watcher import Monitor, MonitorConfig

    cfg = MonitorConfig.load(config, rpc=rpc, contracts=contracts, poll_interval=poll, alerts_file=alerts_file,
                             webhook=webhook, llm_triage=llm_triage, authorization=authorization)
    Monitor(cfg).run(from_block=from_block, max_blocks=max_blocks)


@app.command()
def respond(
    rpc: str = typer.Option(...), contract: str = typer.Option(...),
    action: str = typer.Option(..., help="Function signature to call, e.g. 'pause()'"),
    authorization: Optional[Path] = typer.Option(None, exists=True),
    dry_run: bool = typer.Option(True, "--dry-run/--execute"),
):
    """Execute an incident-response action (e.g. pause). Live chains require explicit authorization."""
    from breachzero.monitor.responder import Responder

    Responder(rpc, authorization).execute(contract, action, dry_run=dry_run)


@app.command()
def serve(
    host: str = typer.Option("127.0.0.1", help="Interface to bind (keep it on loopback unless you add auth)"),
    port: int = typer.Option(8787, help="Port for the API and the web app"),
):
    """Start the web app: API on /api, plus the built React app from web/dist when present."""
    import uvicorn

    from breachzero.server.app import DIST, create_app

    if not (DIST / "index.html").exists():
        console.print("[yellow]web/dist not found:[/] serving the API only. Build the app with "
                      "`npm --prefix web run build`, or run `npm --prefix web run dev` for development.")
    uvicorn.run(create_app(), host=host, port=port, log_level="warning")


if __name__ == "__main__":
    app()
