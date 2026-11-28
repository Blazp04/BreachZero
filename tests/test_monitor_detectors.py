from breachzero.monitor import detectors as D
from breachzero.models import Severity

V = "0x" + "11" * 20
ATT = "0x" + "22" * 20
BOT = "0x" + "33" * 20
ADMIN = "0x" + "44" * 20
TH = {"outflow_pct": 20.0, "outflow_eth": 100.0, "zscore": 4.0, "failed_tx_burst": 3,
      "burst_window_blocks": 20, "correlation_window_blocks": 50, "fresh_contract_blocks": 50}


def ctx(**kw):
    w = D.WatchedContract(address=V, trusted_admins={ADMIN},
                          privileged_selectors={D.selector("setFeeRecipient(address)"): "setFeeRecipient(address)"})
    base = dict(chain_id=31337, block=10, tx={"hash": "0x" + "ab" * 32, "from": ATT, "to": V, "input": "0x"},
                receipt={"status": 1, "logs": []}, trace=None, watched=w)
    base.update(kw)
    return D.TxContext(**base)


def test_reentrancy_detected_only_for_nested_entry():
    trace = {"from": ATT, "to": BOT, "type": "CALL", "calls": [
        {"from": BOT, "to": V, "type": "CALL", "calls": [
            {"from": V, "to": BOT, "type": "CALL", "value": "0xde0b6b3a7640000", "calls": [
                {"from": BOT, "to": V, "type": "CALL"}]}]}]}
    alerts = D.reentrancy_trace(ctx(trace=trace, native_out=10**18), D.MonitorState(), TH)
    assert alerts and alerts[0].severity == Severity.CRITICAL
    flat = {"from": ATT, "to": V, "type": "CALL", "calls": [{"from": V, "to": ATT, "type": "CALL"}]}
    assert D.reentrancy_trace(ctx(trace=flat), D.MonitorState(), TH) == []


def test_untrusted_privileged_call_and_probe():
    data = D.selector("setFeeRecipient(address)") + "00" * 32
    ok = D.privileged_calls(ctx(tx={"hash": "0x01", "from": ATT, "to": V, "input": data}), D.MonitorState(), TH)
    assert ok[0].severity == Severity.CRITICAL
    failed = D.privileged_calls(ctx(tx={"hash": "0x02", "from": ATT, "to": V, "input": data},
                                    receipt={"status": 0, "logs": []}), D.MonitorState(), TH)
    assert failed[0].severity == Severity.MEDIUM
    trusted = D.privileged_calls(ctx(tx={"hash": "0x03", "from": ADMIN, "to": V, "input": data}), D.MonitorState(), TH)
    assert trusted == []


def test_outflow_thresholds():
    st = D.MonitorState()
    small = D.value_outflow(ctx(native_out=10**17, balance_before=100 * 10**18), st, TH)
    assert small == []
    big = D.value_outflow(ctx(native_out=60 * 10**18, balance_before=100 * 10**18), st, TH)
    assert big and big[0].severity == Severity.CRITICAL


def test_failed_burst_and_correlation():
    st = D.MonitorState()
    fired = []
    for b in (10, 11, 12):
        fired += D.failed_tx_burst(ctx(block=b, receipt={"status": 0, "logs": []}), st, TH)
    assert len(fired) == 1
    alerts = [D._alert(ctx(), "a", Severity.HIGH, "t", "b", {}, []),
              D._alert(ctx(), "b", Severity.HIGH, "t", "b", {}, []),
              D._alert(ctx(), "c", Severity.HIGH, "t", "b", {}, [])]
    out = D.correlate(alerts, ctx(), st, TH)
    assert any(a.detector == "correlated_sequence" for a in out)


def test_privileged_event_new_untrusted_owner():
    log = {"address": V, "topics": [D.sig_topic("OwnershipTransferred(address,address)"),
                                    "0x" + "00" * 12 + ADMIN[2:], "0x" + "00" * 12 + ATT[2:]]}
    alerts = D.privileged_events(ctx(tx={"hash": "0x04", "from": ADMIN, "to": V},
                                     receipt={"status": 1, "logs": [log]}), D.MonitorState(), TH)
    assert alerts[0].severity == Severity.CRITICAL and alerts[0].evidence["new_party"] == ATT
