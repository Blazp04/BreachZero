"""Detection rules for post-deployment monitoring.

Each detector receives a TxContext (one transaction that touched a watched contract,
enriched with receipt, logs, call trace and state probes) plus shared MonitorState, and
returns zero or more Alerts. Detectors are deliberately simple and explainable: every
alert carries the evidence that triggered it.
"""

from __future__ import annotations

import statistics
import uuid
from collections import defaultdict, deque
from dataclasses import dataclass, field
from typing import Any

from web3 import Web3

from breachzero.models import Alert, Severity


def sig_topic(sig: str) -> str:
    return "0x" + Web3.keccak(text=sig).hex().removeprefix("0x")


def selector(sig: str) -> str:
    return "0x" + Web3.keccak(text=sig).hex().removeprefix("0x")[:8]


PRIVILEGED_EVENTS = {
    sig_topic("OwnershipTransferred(address,address)"): "OwnershipTransferred",
    sig_topic("OwnershipTransferStarted(address,address)"): "OwnershipTransferStarted",
    sig_topic("RoleGranted(bytes32,address,address)"): "RoleGranted",
    sig_topic("RoleRevoked(bytes32,address,address)"): "RoleRevoked",
    sig_topic("RoleAdminChanged(bytes32,bytes32,bytes32)"): "RoleAdminChanged",
    sig_topic("AdminChanged(address,address)"): "AdminChanged",
    sig_topic("Upgraded(address)"): "Upgraded",
    sig_topic("BeaconUpgraded(address)"): "BeaconUpgraded",
    sig_topic("Paused(address)"): "Paused",
    sig_topic("Unpaused(address)"): "Unpaused",
}
TRANSFER_TOPIC = sig_topic("Transfer(address,address,uint256)")
FLASH_LOAN_TOPICS = {
    sig_topic("FlashLoan(address,address,address,uint256,uint8,uint256,uint16)"): "Aave V3 FlashLoan",
    sig_topic("FlashLoan(address,address,uint256,uint256)"): "Balancer FlashLoan",
    sig_topic("Flash(address,address,uint256,uint256,uint256,uint256)"): "Uniswap V3 Flash",
}
DEFAULT_PRIVILEGED_SIGS = [
    "transferOwnership(address)", "renounceOwnership()", "acceptOwnership()", "setOwner(address)",
    "grantRole(bytes32,address)", "revokeRole(bytes32,address)", "renounceRole(bytes32,address)",
    "upgradeTo(address)", "upgradeToAndCall(address,bytes)", "changeAdmin(address)",
    "pause()", "unpause()", "setFee(uint256)", "setFeeRecipient(address)", "setOracle(address)",
    "setPriceFeed(address)", "mint(address,uint256)", "sweep(address)", "rescueTokens(address,address,uint256)",
    "emergencyWithdraw()", "withdrawAll()", "setImplementation(address)",
]
EIP1967_SLOTS = {
    "eip1967.implementation": "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc",
    "eip1967.admin": "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103",
    "eip1967.beacon": "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50",
}
BASE_SCORE = {Severity.CRITICAL: 90, Severity.HIGH: 70, Severity.MEDIUM: 45, Severity.LOW: 20, Severity.INFO: 5}


@dataclass
class WatchedContract:
    address: str
    name: str = ""
    trusted_admins: set[str] = field(default_factory=set)
    privileged_selectors: dict[str, str] = field(default_factory=dict)  # selector -> signature
    view_probes: list[str] = field(default_factory=list)                # e.g. "owner()(address)"
    storage_slots: dict[str, str] = field(default_factory=dict)         # name -> slot


@dataclass
class TxContext:
    chain_id: int
    block: int
    tx: dict
    receipt: dict
    trace: dict | None
    watched: WatchedContract
    native_out: int = 0              # wei sent out of the watched contract in this tx (from trace)
    native_in: int = 0
    balance_before: int | None = None
    token_outflows: list[dict] = field(default_factory=list)
    probe_changes: dict[str, tuple[Any, Any]] = field(default_factory=dict)
    caller_code_age: int | None = None  # blocks since the direct caller contract appeared (None = EOA/unknown)
    direct_caller: str | None = None

    @property
    def sender(self) -> str:
        return (self.tx.get("from") or "").lower()

    @property
    def hash(self) -> str:
        h = self.tx.get("hash")
        return h if isinstance(h, str) else "0x" + bytes(h).hex()

    @property
    def failed(self) -> bool:
        return int(self.receipt.get("status", 1)) == 0


@dataclass
class MonitorState:
    outflow_history: dict[str, deque] = field(default_factory=lambda: defaultdict(lambda: deque(maxlen=200)))
    failures: dict[tuple[str, str], deque] = field(default_factory=lambda: defaultdict(lambda: deque(maxlen=50)))
    sender_alerts: dict[tuple[str, str], deque] = field(default_factory=lambda: defaultdict(lambda: deque(maxlen=50)))


def _alert(ctx: TxContext, detector: str, severity: Severity, title: str, behavior: str, evidence: dict,
           actions: list[str], score_bonus: int = 0, assessment: str = "") -> Alert:
    return Alert(
        id=f"AL-{uuid.uuid4().hex[:8]}", chain_id=ctx.chain_id, contract=ctx.watched.address,
        detector=detector, severity=severity, risk_score=min(100, BASE_SCORE[severity] + score_bonus),
        title=title, suspected_behavior=behavior, transactions=[ctx.hash], block_number=ctx.block,
        evidence={"tx_from": ctx.sender, "tx_to": ctx.tx.get("to"), **evidence},
        risk_assessment=assessment, recommended_actions=actions,
    )


def _addr_topic(t) -> str:
    h = t if isinstance(t, str) else "0x" + bytes(t).hex()
    return "0x" + h[-40:]


def _hex(x) -> str:
    return x if isinstance(x, str) else "0x" + bytes(x).hex()


# ---------------------------------------------------------------------------- detectors
def privileged_events(ctx: TxContext, st: MonitorState, th: dict) -> list[Alert]:
    out = []
    for log in ctx.receipt.get("logs", []):
        if (log.get("address") or "").lower() != ctx.watched.address.lower() or not log.get("topics"):
            continue
        name = PRIVILEGED_EVENTS.get(_hex(log["topics"][0]))
        if not name:
            continue
        untrusted = ctx.watched.trusted_admins and ctx.sender not in ctx.watched.trusted_admins
        new_party = _addr_topic(log["topics"][2]) if name in {"OwnershipTransferred", "RoleGranted",
                                                              "OwnershipTransferStarted"} and len(log["topics"]) > 2 else None
        new_untrusted = bool(new_party and ctx.watched.trusted_admins and new_party not in ctx.watched.trusted_admins)
        sev = Severity.CRITICAL if (untrusted or new_untrusted) and name not in {"Paused"} else Severity.HIGH
        if name in {"Paused", "Unpaused"} and not untrusted:
            sev = Severity.MEDIUM
        out.append(_alert(
            ctx, "privileged_event", sev, f"{name} emitted by {ctx.watched.name or ctx.watched.address}",
            f"Administrative event {name}" + (" triggered by an account outside the trusted admin set" if untrusted else "")
            + (f"; new privileged party {new_party} is not a trusted admin" if new_untrusted else ""),
            {"event": name, "topics": [_hex(t) for t in log["topics"]], "new_party": new_party},
            ["Confirm with the contract owners that this change was intended",
             "If not intended: pause affected functionality (requires authorization) and rotate keys"],
            score_bonus=10 if untrusted or new_untrusted else 0,
            assessment="Unauthorized administrative changes typically precede fund theft or permanent takeover."
            if untrusted or new_untrusted else "Administrative change by a trusted account; verify intent."))
    return out


def privileged_calls(ctx: TxContext, st: MonitorState, th: dict) -> list[Alert]:
    data = _hex(ctx.tx.get("input") or ctx.tx.get("data") or "0x")
    to = (ctx.tx.get("to") or "").lower()
    if to != ctx.watched.address.lower() or len(data) < 10:
        return []
    sig = ctx.watched.privileged_selectors.get(data[:10])
    if not sig:
        return []
    trusted = ctx.watched.trusted_admins
    if trusted and ctx.sender in trusted:
        return []
    if ctx.failed:
        sev, behavior = Severity.MEDIUM, f"Rejected attempt to call privileged function {sig} by an untrusted account (probing)"
    else:
        sev, behavior = Severity.CRITICAL, f"Untrusted account successfully executed privileged function {sig}"
    return [_alert(ctx, "privileged_call", sev, f"Privileged call {sig} from untrusted sender", behavior,
                   {"function": sig, "calldata": data[:266], "succeeded": not ctx.failed},
                   ["Verify the access control of this function immediately",
                    "Prepare an authorized pause / mitigation if funds are at risk"],
                   assessment="A successful privileged call by an unknown account indicates broken access control "
                   "or compromised keys." if not ctx.failed else "Failed privileged calls often precede an attack.")]


def state_probes(ctx: TxContext, st: MonitorState, th: dict) -> list[Alert]:
    out = []
    for name, (before, after) in ctx.probe_changes.items():
        lname = name.lower()
        critical = any(k in lname for k in ("owner", "admin", "implementation", "eip1967", "beacon", "governor"))
        sev = Severity.CRITICAL if critical else (Severity.MEDIUM if any(
            k in lname for k in ("fee", "oracle", "paused", "recipient", "treasury", "price")) else Severity.LOW)
        if critical and isinstance(after, str) and after.lower() in ctx.watched.trusted_admins:
            sev = Severity.MEDIUM
        if ctx.watched.trusted_admins and ctx.sender in ctx.watched.trusted_admins and not critical:
            sev = Severity.LOW  # expected configuration change by a trusted operator
        out.append(_alert(ctx, "state_change", sev, f"Sensitive state changed: {name}",
                          f"{name} changed from {before} to {after}", {"probe": name, "before": str(before),
                                                                       "after": str(after)},
                          ["Confirm the change was authorized", "Check which transaction and caller caused it"],
                          assessment="Changes to ownership/implementation give full control of the contract."
                          if critical else "Configuration change that can redirect value or alter behaviour."))
    return out


def value_outflow(ctx: TxContext, st: MonitorState, th: dict) -> list[Alert]:
    out = []
    key = ctx.watched.address.lower()
    hist = st.outflow_history[key]
    if ctx.native_out:
        pct = (ctx.native_out / ctx.balance_before * 100) if ctx.balance_before else None
        eth = ctx.native_out / 1e18
        z = None
        if len(hist) >= 10:
            mu, sd = statistics.mean(hist), statistics.pstdev(hist) or 1.0
            z = (ctx.native_out - mu) / sd
        triggers = []
        if pct is not None and pct >= th["outflow_pct"]:
            triggers.append(f"{pct:.1f}% of the contract balance")
        if eth >= th["outflow_eth"]:
            triggers.append(f"{eth:.4f} ETH (absolute threshold {th['outflow_eth']})")
        if z is not None and z >= th["zscore"]:
            triggers.append(f"{z:.1f} standard deviations above the recent outflow baseline")
        if triggers:
            sev = Severity.CRITICAL if (pct or 0) >= 50 else Severity.HIGH
            out.append(_alert(ctx, "value_outflow", sev, f"Unusual ETH outflow: {eth:.4f} ETH",
                              "Large or anomalous value left the contract: " + "; ".join(triggers),
                              {"wei_out": str(ctx.native_out), "balance_before_wei": str(ctx.balance_before),
                               "pct_of_balance": pct, "zscore": z},
                              ["Check whether the recipient is entitled to these funds",
                               "If unexpected, pause withdrawals (requires authorization)"],
                              score_bonus=int(min(10, (pct or 0) / 10)),
                              assessment="Rapid loss of a large share of TVL is the main signature of an exploit."))
        hist.append(ctx.native_out)
    for t in ctx.token_outflows:
        if t.get("pct") is not None and t["pct"] >= th["outflow_pct"]:
            out.append(_alert(ctx, "token_outflow", Severity.HIGH if t["pct"] < 50 else Severity.CRITICAL,
                              f"Large token outflow from {ctx.watched.name or key}",
                              f"{t['pct']:.1f}% of the contract's {t['token']} balance transferred to {t['to']}",
                              t, ["Verify the transfer is a legitimate withdrawal"]))
    return out


def reentrancy_trace(ctx: TxContext, st: MonitorState, th: dict) -> list[Alert]:
    if not ctx.trace:
        return []
    target = ctx.watched.address.lower()
    hits: list[list[str]] = []

    def walk(frame: dict, ancestors: list[str]):
        # ancestors = targets of all enclosing call frames. A frame into the watched contract
        # while it is already on the stack (and not a direct self-call) is a re-entry.
        to = (frame.get("to") or "").lower()
        if to == target and target in ancestors and ancestors[-1] != target:
            hits.append([(ctx.trace.get("from") or "").lower(), *ancestors, f"{to} ({frame.get('type', 'CALL')})"])
        for c in frame.get("calls") or []:
            walk(c, ancestors + [to])

    walk(ctx.trace, [])
    if not hits:
        return []
    net_out = ctx.native_out - ctx.native_in
    sev = Severity.CRITICAL if net_out > 0 else Severity.HIGH
    return [_alert(ctx, "reentrancy_pattern", sev, "Re-entrant call into watched contract",
                   "The watched contract was called again by an external contract while one of its own calls "
                   "was still executing (call path shown in evidence)." +
                   (f" Net {net_out / 1e18:.4f} ETH left the contract in the same transaction." if net_out > 0
                    else " No net value left the contract in this transaction."),
                   {"call_paths": [" -> ".join(p) for p in hits[:5]], "wei_out": str(ctx.native_out),
                    "wei_in": str(ctx.native_in)},
                   ["Inspect the call trace of the transaction", "Pause affected functions if funds moved "
                    "(requires authorization)", "Check balances/accounting for inconsistencies"],
                   score_bonus=10 if net_out > 0 else 0,
                   assessment="Re-entrancy during an external call is the pattern behind many historical drains.")]


def flash_loan(ctx: TxContext, st: MonitorState, th: dict) -> list[Alert]:
    names = [FLASH_LOAN_TOPICS[_hex(l["topics"][0])] for l in ctx.receipt.get("logs", [])
             if l.get("topics") and _hex(l["topics"][0]) in FLASH_LOAN_TOPICS]
    if not names:
        return []
    return [_alert(ctx, "flash_loan", Severity.HIGH, "Flash loan used in a transaction touching the contract",
                   f"Transaction includes {', '.join(sorted(set(names)))} and interacts with the watched contract",
                   {"flash_loans": names},
                   ["Check for price/oracle manipulation and abnormal balance changes in the same tx"],
                   assessment="Flash loans are commonly used to finance price-manipulation and governance attacks.")]


def fresh_contract_caller(ctx: TxContext, st: MonitorState, th: dict) -> list[Alert]:
    if ctx.caller_code_age is None or ctx.caller_code_age > th["fresh_contract_blocks"]:
        return []
    return [_alert(ctx, "fresh_contract_caller", Severity.MEDIUM, "Newly deployed contract interacting with target",
                   f"Direct caller {ctx.direct_caller} was deployed {ctx.caller_code_age} block(s) ago",
                   {"caller": ctx.direct_caller, "code_age_blocks": ctx.caller_code_age},
                   ["Review the caller contract's bytecode / verified source"],
                   assessment="Attack contracts are usually deployed shortly before use.")]


def failed_tx_burst(ctx: TxContext, st: MonitorState, th: dict) -> list[Alert]:
    if not ctx.failed:
        return []
    q = st.failures[(ctx.watched.address.lower(), ctx.sender)]
    q.append(ctx.block)
    recent = [b for b in q if ctx.block - b <= th["burst_window_blocks"]]
    if len(recent) == th["failed_tx_burst"]:
        return [_alert(ctx, "failed_tx_burst", Severity.MEDIUM, "Burst of failing transactions from one sender",
                       f"{len(recent)} reverted transactions from {ctx.sender} within "
                       f"{th['burst_window_blocks']} blocks", {"blocks": recent},
                       ["Inspect the reverted calls; attackers often probe before a successful exploit"],
                       assessment="Repeated reverts can indicate an attacker probing for a working exploit path.")]
    return []


DETECTORS = [privileged_events, privileged_calls, state_probes, value_outflow, reentrancy_trace,
             flash_loan, fresh_contract_caller, failed_tx_burst]


def correlate(alerts: list[Alert], ctx: TxContext, st: MonitorState, th: dict) -> list[Alert]:
    """Escalate when the same sender triggers several distinct detectors in a short window."""
    if not alerts:
        return alerts
    key = (ctx.watched.address.lower(), ctx.sender)
    q = st.sender_alerts[key]
    for a in alerts:
        q.append((ctx.block, a.detector, a.id, ctx.hash))
    recent = [x for x in q if ctx.block - x[0] <= th["correlation_window_blocks"]]
    detectors = sorted({x[1] for x in recent})
    if len(detectors) >= 3 and not any(a.detector == "correlated_sequence" for a in alerts):
        txs = list(dict.fromkeys(x[3] for x in recent))
        corr = _alert(ctx, "correlated_sequence", Severity.CRITICAL,
                      f"Suspicious transaction sequence from {ctx.sender}",
                      f"{len(detectors)} different detectors fired for the same sender within "
                      f"{th['correlation_window_blocks']} blocks: {', '.join(detectors)}",
                      {"detectors": detectors, "related_alerts": [x[2] for x in recent]},
                      ["Treat as a likely active attack: escalate to incident response",
                       "Consider an authorized pause of the contract"], score_bonus=10,
                      assessment="Multiple independent signals from one actor strongly suggest coordinated malicious activity.")
        corr.transactions = txs
        alerts.append(corr)
    return alerts
