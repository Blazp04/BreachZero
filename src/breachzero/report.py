"""Report rendering: JSON (machine-readable), Markdown and a self-contained HTML page."""

from __future__ import annotations

import base64
import datetime as _dt
import difflib
import json
import math
import re
from pathlib import Path
from types import SimpleNamespace

from jinja2 import Environment

from breachzero.models import AuditReport, FindingStatus

SEV_ORDER = ["critical", "high", "medium", "low", "informational"]


def _context(r: AuditReport, diff: str, ws, eng) -> dict:
    findings = sorted(r.findings, key=lambda f: (SEV_ORDER.index(f.severity.value), f.id))
    test_sources = {}
    for f in findings:
        if f.regression_test:
            p = ws.path / f.regression_test
            if p.exists():
                test_sources[f.id] = p.read_text()
    counts = {s: sum(1 for f in findings if f.severity.value == s) for s in SEV_ORDER}
    status_counts: dict[str, int] = {}
    for f in findings:
        status_counts[f.status.value] = status_counts.get(f.status.value, 0) + 1
    all_runs = [tr for it in r.iterations for tr in it.tool_runs]
    tools_used = sorted({tr.tool for tr in all_runs})
    return dict(r=r, findings=findings, counts=counts, status_counts=status_counts, diff=diff,
                test_sources=test_sources, tool_findings=list(eng.tool_findings.values()),
                final=r.iterations[-1] if r.iterations else None, tools_used=tools_used,
                remediation=eng.remediation, coverage=eng.coverage_notes, all_runs=all_runs)


MD = """\
# BreachZero security assessment — {{ r.target }}

**Run:** `{{ r.run_id }}` · **Started:** {{ r.started_at }} · **Finished:** {{ r.finished_at }}

> **Verdict:** {{ r.verdict }}
>
> BreachZero never certifies a contract as secure. This report lists the tests performed, the findings,
> the limitations of the assessment and the remaining risks.

## Summary
| Severity | Count |
|---|---|
{% for s, n in counts.items() %}| {{ s }} | {{ n }} |
{% endfor %}
Status: {% for s, n in status_counts.items() %}{{ s }}={{ n }} {% endfor %}
Iterations: {{ r.iterations|length }} · Tools used: {{ tools_used|join(', ') }}

## Acceptance criteria (final version)
| Criterion | Result | Detail |
|---|---|---|
{% for c in final.criteria %}| {{ c.description }} | {{ 'PASS' if c.passed else ('FAIL' if c.required else 'n/a') }} | {{ c.detail|replace('|','/') }} |
{% endfor %}

## Findings
{% for f in findings %}
### {{ f.id }} — {{ f.title }}
- **Severity:** {{ f.severity.value }} · **Status:** {{ f.status.value }} · **Category:** {{ f.category.value }}
- **Affected:** {{ f.affected|join(', ') }}
- **Found in iteration:** {{ f.found_in_iteration }}{% if f.resolved_in_iteration is not none %} · **Resolved in iteration:** {{ f.resolved_in_iteration }}{% endif %}

**Description.** {{ f.description }}

**Impact.** {{ f.impact }}
{% if f.exploit_scenario %}
**Scenario.** {{ f.exploit_scenario }}
{% endif %}{% if f.recommendation %}
**Recommendation.** {{ f.recommendation }}
{% endif %}{% if f.false_positive_reason %}
**Dismissed as false positive:** {{ f.false_positive_reason }}
{% endif %}{% for e in f.evidence %}
**Evidence ({{ e.kind }}).** {{ e.description }}{% if e.test_path %} `{{ e.test_path }}::{{ e.test_name }}`{% endif %}
{% if e.output_excerpt %}```
{{ e.output_excerpt }}
```{% endif %}
{% endfor %}
{% endfor %}

## Automated tool findings triage
| ID | Tool | Impact | Check | Triage | Linked | Justification |
|---|---|---|---|---|---|---|
{% for t in tool_findings %}| {{ t.id }} | {{ t.tool }} | {{ t.severity }} | {{ t.title }} | {{ t.triage or 'untriaged' }} | {{ t.linked_finding or '' }} | {{ (t.justification or '')|replace('|','/')|replace('\n',' ') }} |
{% endfor %}

## Iteration history
{% for it in r.iterations %}
### Iteration {{ it.iteration }} (`{{ it.contract_sha256[:12] }}`)
- Deployed (sandbox): {{ it.deployed_address }}
- Tests: {{ it.test_outcomes|selectattr('passed')|list|length }}/{{ it.test_outcomes|length }} passed
- Criteria passed: {{ it.criteria|selectattr('passed')|list|length }}/{{ it.criteria|length }}
{% if it.agent_summary %}- Audit agent: {{ it.agent_summary }}
{% endif %}{% if it.remediation_summary %}- Remediation: {{ it.remediation_summary }}
{% endif %}{% endfor %}
{% if diff %}
## Changes from the original contract
```diff
{{ diff }}
```
{% endif %}
## Tests and tools executed
| Tool | Duration (s) | Result |
|---|---|---|
{% for tr in all_runs %}| {{ tr.tool }} | {{ tr.duration_s }} | {{ (tr.summary or ('ok' if tr.ok else 'failed'))|replace('|','/')|replace('\n',' ') }} |
{% endfor %}
{% if coverage %}
**Coverage notes (audit agent):** {{ coverage }}
{% endif %}
## Limitations
{% for l in r.limitations %}- {{ l }}
{% endfor %}
## Residual risks
{% for l in r.residual_risks %}- {{ l }}
{% else %}- None recorded beyond the limitations above.
{% endfor %}
"""

ASSETS = Path(__file__).parent / "report_assets"
# Stamped into the page so a report written by an older template can be told apart and redrawn.
HTML_GENERATOR = "breachzero-report/1"

OPEN = {"confirmed", "suspected", "unreproduced"}
CHECKS = [
    ("slither", "Slither", "Static analysis"),
    ("mythril", "Mythril", "Symbolic execution"),
    ("forge-test", "Foundry tests", "Functional and regression"),
    ("echidna", "Echidna", "Property fuzzing"),
    ("medusa", "Medusa", "Parallel fuzzing"),
]
SEV_LABEL = {"critical": "Critical", "high": "High", "medium": "Medium", "low": "Low", "informational": "Info"}


def _duration(seconds: float) -> str:
    if seconds < 10:
        return f"{seconds:.1f}s"
    if seconds < 60:
        return f"{round(seconds)}s"
    m, s = divmod(round(seconds), 60)
    return f"{m}m {s:02d}s" if m < 60 else f"{m // 60}h {m % 60:02d}m"


def _when(iso: str | None) -> _dt.datetime | None:
    try:
        return _dt.datetime.fromisoformat(iso) if iso else None
    except ValueError:
        return None


def _title(s: str) -> str:
    return s.replace("-", " ").replace("_", " ").capitalize()


def _tidy(summary: str) -> str:
    """A tool's one-line result without its own name in front."""
    s = re.sub(r"^(slither|mythril|echidna|medusa):\s*", "", summary or "", flags=re.I)
    s = re.sub(r"(\d+) issue\(s\)", lambda m: f"{m[1]} issue{'' if m[1] == '1' else 's'}", s)
    return s.replace("Informational", "Info")


def _tone(tool: str, summary: str, ok: bool) -> str:
    s = _tidy(summary)
    if not ok:
        return "bad"
    if tool == "slither":
        return "warn" if re.search(r"[1-9]\d* (High|Medium)", s) else "ok"
    if tool == "mythril":
        return "warn" if re.search(r"[1-9]\d* issue", s) else "ok"
    if tool in ("echidna", "medusa"):
        return "bad" if re.search(r"[1-9]\d* failed", s) else "ok"
    return "ok"


def _check_cell(it, tool: str) -> dict | None:
    """What one check came to on one version of the contract."""
    runs = [t for t in it.tool_runs if t.tool == tool]
    if not runs:
        return None
    last, seconds = runs[-1], sum(t.duration_s for t in runs)
    # Single tests are re-run many times; the version's own test list is the result that counts.
    if tool == "forge-test" and it.test_outcomes:
        passed, total = sum(o.passed for o in it.test_outcomes), len(it.test_outcomes)
        return dict(text=f"{passed}/{total} tests passed", tone="ok" if passed == total else "bad", seconds=seconds)
    if not last.available:
        return dict(text="Not installed", tone="info", seconds=seconds)
    return dict(text=_tidy(last.summary) or ("Finished" if last.ok else "Failed"),
                tone=_tone(tool, last.summary, last.ok), seconds=seconds)


def _criterion_detail(name: str, detail: str) -> str:
    d = re.sub(r";\s*failing:\s*$", "", detail or "")
    d = re.sub(r"(echidna|medusa):\w+:\s*(echidna|medusa):\s*", lambda m: m[1].capitalize() + " ", d)
    return "" if name == "independent_reaudit" and d == "done" else d


def _ring(criteria: list[dict], size: int = 172, stroke: int = 13) -> dict:
    """The acceptance ring from the app: one arc per criterion."""
    n = len(criteria) or 8
    c, r, slice_ = size / 2, size / 2 - stroke / 2 - 1, 360 / n
    gap = min(slice_ * 0.28, 9)

    def at(deg: float) -> str:
        return f"{c + r * math.cos(math.radians(deg)):.2f} {c + r * math.sin(math.radians(deg)):.2f}"

    arcs = [dict(d=f"M {at(-90 + i * slice_ + gap / 2)} A {r:.2f} {r:.2f} 0 0 1 {at(-90 + (i + 1) * slice_ - gap / 2)}",
                 state=criteria[i]["state"] if criteria else "na") for i in range(n)]
    return dict(size=size, stroke=stroke, arcs=arcs)


def _lifecycle(f) -> list[dict]:
    """Where a finding is in its life: raised, proven by the harness, fixed."""
    st = f.status.value
    proven = st in ("confirmed", "resolved")
    middle = ("Proven by a test" if proven else "Not reproduced" if st == "unreproduced"
              else "Dismissed" if st == "false_positive" else "Not validated")
    last = (f"Fixed in v{f.resolved_in_iteration if f.resolved_in_iteration is not None else '?'}" if st == "resolved"
            else "No fix needed" if st == "false_positive" else "Not fixed")
    return [dict(label=f"Found in v{f.found_in_iteration}", done=True), dict(label=middle, done=proven),
            dict(label=last, done=st == "resolved")]


def _finding_view(f, test_source: str | None) -> dict:
    places = []
    for a in f.affected:
        m = re.match(r"^(.*?)\s*\(([^()]+:\d+)\)$", a)
        places.append(dict(what=m[1], where=m[2]) if m else dict(what=a, where=None))
    steps = [s for s in (re.sub(r"^\s*\d+[.)]\s*", "", l).strip() for l in (f.exploit_scenario or "").split("\n")) if s]
    tools = []
    for t in f.source_tools:
        tool, _, rule = t.partition(":")
        name = "Manual review" if tool == "manual" else tool[:1].upper() + tool[1:]
        tools.append(f"{name} · {rule}" if rule else name)
    # Raw analyser output (indented, bulleted) reads better set as output than as prose.
    raw = "\t" in f.description or bool(re.search(r"\n\s*-\s", f.description))
    return dict(f=f, sev=f.severity.value, sev_label=SEV_LABEL[f.severity.value], category=_title(f.category.value),
                life=_lifecycle(f), places=places, steps=steps, tools=tools, raw=raw,
                description=f.description.replace("\t", "  ") if raw else f.description,
                test_lines=test_source.rstrip("\n").split("\n") if test_source else None)


def _diff_files(diff: str) -> list[dict]:
    """A unified diff split into its files, each line tagged as added, removed, hunk header or context."""
    files: list[dict] = []
    for line in diff.splitlines():
        if line.startswith("--- "):
            files.append(dict(a=line[4:], b="", name=line[4:].split("/", 1)[-1], adds=0, dels=0, lines=[]))
        elif not files:
            continue
        elif line.startswith("+++ "):
            files[-1]["b"] = line[4:]
        elif line.startswith("@@"):
            files[-1]["lines"].append(("hunk", line))
        elif line.startswith("+"):
            files[-1]["adds"] += 1
            files[-1]["lines"].append(("add", line[1:]))
        elif line.startswith("-"):
            files[-1]["dels"] += 1
            files[-1]["lines"].append(("del", line[1:]))
        else:
            files[-1]["lines"].append(("ctx", line[1:]))
    return files


def _html_view(ctx: dict) -> dict:
    """Everything the HTML page shows that is not a plain field of the report."""
    r, findings, final = ctx["r"], ctx["findings"], ctx["final"]
    criteria = [dict(label=c.description, detail=_criterion_detail(c.name, c.detail),
                     state="pass" if c.passed else "fail" if c.required else "na")
                for c in (final.criteria if final else [])]
    start, end = _when(r.started_at), _when(r.finished_at)
    n_open = sum(f.status.value in OPEN for f in findings)
    n_resolved = sum(f.status.value == "resolved" for f in findings)
    tests = final.test_outcomes if final else []
    model = (r.llm_usage or {}).get("model")
    tokens = sum(int((r.llm_usage or {}).get(k) or 0) for k in ("input_tokens", "output_tokens"))

    versions = []
    for it in r.iterations:
        try:
            deployed = json.loads(it.deployed_address) if it.deployed_address else {}
            deployed = list(deployed.items()) if isinstance(deployed, dict) else [("", str(deployed))]
        except ValueError:
            deployed = [("", it.deployed_address)]
        versions.append(dict(
            it=it, deployed=deployed, tests_passed=sum(o.passed for o in it.test_outcomes),
            criteria_passed=sum(c.passed for c in it.criteria),
            found=sum(f.found_in_iteration == it.iteration for f in findings),
            fixed=sum(f.resolved_in_iteration == it.iteration for f in findings)))

    checks = []
    for tool, name, role in CHECKS:
        cells = [_check_cell(it, tool) for it in r.iterations]
        ran = [c for c in cells if c]
        checks.append(dict(name=name, role=role, cells=cells,
                           time=_duration(sum(c["seconds"] for c in ran)) if ran else ""))

    tool_findings = ctx["tool_findings"]
    need_triage = [t for t in tool_findings if t.severity in ("Critical", "High", "Medium")]
    return dict(
        generator=HTML_GENERATOR,
        fonts={k: base64.b64encode(p.read_bytes()).decode() if (p := ASSETS / f"{n}.woff2").exists() else ""
               for k, n in (("display", "bricolage-grotesque"), ("sans", "inter"), ("mono", "jetbrains-mono"))},
        date=f"{start.day} {start:%b %Y}" if start else "",
        started=f"{start.day} {start:%b %Y, %H:%M} UTC" if start else r.started_at,
        duration=_duration((end - start).total_seconds()) if start and end else "–",
        agents="Tools only, AI agents off" if not model else _title(model) if model == "scripted playbook" else model,
        tokens=f"{tokens:,}" if tokens else "",
        version=final.iteration if final else 0,
        criteria=criteria, passed=sum(c["state"] == "pass" for c in criteria), ring=_ring(criteria),
        tests=f"{sum(o.passed for o in tests)}/{len(tests)}" if tests else "–",
        n_open=n_open, n_resolved=n_resolved, n_other=len(findings) - n_open - n_resolved,
        sev=[dict(key=s, label=SEV_LABEL[s], n=ctx["counts"][s]) for s in SEV_ORDER],
        findings=[_finding_view(f, ctx["test_sources"].get(f.id)) for f in findings],
        versions=versions, checks=checks,
        tool_seconds=_duration(sum(t.duration_s for t in ctx["all_runs"])),
        untriaged=sum(not t.triage for t in need_triage), need_triage=len(need_triage),
        diff_files=_diff_files(ctx["diff"]),
    )


def _render_html(ctx: dict, template: Path | None = None) -> str:
    env = Environment(autoescape=True, trim_blocks=True, lstrip_blocks=True)
    return env.from_string((template or ASSETS / "report.html.j2").read_text()).render(**ctx, v=_html_view(ctx))


def rerender_html(run_dir: Path, template: Path | None = None, out_name: str = "report.html") -> Path | None:
    """Redraw report.html of a finished run from what the run left on disk."""
    src = run_dir / "report.json"
    if not src.exists():
        return None
    r = AuditReport.model_validate_json(src.read_text())
    versions, n = run_dir / "versions", r.iterations[-1].iteration if r.iterations else 0
    diff: list[str] = []
    if n and (versions / "v0").is_dir() and (versions / f"v{n}").is_dir():
        va, vb = versions / "v0", versions / f"v{n}"
        for f in sorted({p.name for p in va.glob("*.sol")} | {p.name for p in vb.glob("*.sol")}):
            la = (va / f).read_text().splitlines() if (va / f).exists() else []
            lb = (vb / f).read_text().splitlines() if (vb / f).exists() else []
            diff += difflib.unified_diff(la, lb, f"v0/{f}", f"v{n}/{f}", lineterm="")
    tf = run_dir / "tool_findings.json"
    coverage = ""
    if (run_dir / "events.jsonl").exists():
        for line in (run_dir / "events.jsonl").read_text().splitlines():
            if '"agent.report"' in line:
                try:
                    coverage = json.loads(line).get("coverage") or coverage
                except ValueError:
                    pass
    eng = SimpleNamespace(
        tool_findings={i: SimpleNamespace(**t) for i, t in enumerate(json.loads(tf.read_text()) if tf.exists() else [])},
        remediation={}, coverage_notes=coverage)
    out = run_dir / out_name
    out.write_text(_render_html(_context(r, "\n".join(diff), SimpleNamespace(path=run_dir / "workspace"), eng), template))
    return out


def write_all(r: AuditReport, run_dir: Path, diff: str, ws, eng) -> None:
    env = Environment(autoescape=False, trim_blocks=False)
    ctx = _context(r, diff, ws, eng)
    (run_dir / "report.json").write_text(r.model_dump_json(indent=2))
    (run_dir / "report.md").write_text(env.from_string(MD).render(**ctx))
    (run_dir / "report.html").write_text(_render_html(ctx))
    (run_dir / "tool_findings.json").write_text(json.dumps(
        [t.__dict__ for t in eng.tool_findings.values()], indent=2, default=str))
