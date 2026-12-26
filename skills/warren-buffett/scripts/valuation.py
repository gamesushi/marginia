#!/usr/bin/env python3
"""Explicit-cash-flow DCF. Python 3.9+ standard library; no network or trading."""

import argparse
import datetime
import json
import math
import re
import sys
from pathlib import Path


class ValuationError(ValueError):
    """An invalid financial assumption or unsupported input."""


SCALES = {"units", "thousands", "millions", "billions"}


def _object(value, path, required, optional=()):
    if not isinstance(value, dict):
        raise ValuationError(path + " must be an object")
    missing = set(required) - set(value)
    extra = set(value) - set(required) - set(optional)
    if missing:
        raise ValuationError(path + " is missing: " + ", ".join(sorted(missing)))
    if extra:
        raise ValuationError(path + " has unsupported fields: " + ", ".join(sorted(map(str, extra))))
    return value


def _text(value, path):
    if not isinstance(value, str) or not value.strip():
        raise ValuationError(path + " must be a nonempty string")
    return value


def _number(value, path, minimum=None, maximum=None, positive=False):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValuationError(path + " must be a finite number, not a boolean")
    try:
        number = float(value)
    except (OverflowError, ValueError):
        raise ValuationError(path + " must be finite") from None
    if not math.isfinite(number):
        raise ValuationError(path + " must be finite")
    if positive and number <= 0:
        raise ValuationError(path + " must be greater than zero")
    if minimum is not None and number < minimum:
        raise ValuationError(path + " must be at least " + str(minimum))
    if maximum is not None and number > maximum:
        raise ValuationError(path + " must be at most " + str(maximum))
    return number


def _boolean(value, path):
    if type(value) is not bool:
        raise ValuationError(path + " must be an explicit boolean")
    return value


def _result(number, path):
    if not math.isfinite(number):
        raise ValuationError(path + " overflowed; use financially meaningful finite inputs")
    return number


def _sum(values, path):
    try:
        return _result(math.fsum(values), path)
    except OverflowError:
        raise ValuationError(path + " overflowed") from None


def _scenario(raw, path):
    _object(raw, path, {"label", "cash_flows", "discount_rate", "terminal"}, {"probability"})
    label = _text(raw["label"], path + ".label")
    rate = _number(raw["discount_rate"], path + ".discount_rate", positive=True)
    flows = raw["cash_flows"]
    if not isinstance(flows, list) or not 1 <= len(flows) <= 100:
        raise ValuationError(path + ".cash_flows must contain 1–100 annual cash flows")
    flows = [_number(value, path + ".cash_flows[" + str(i) + "]") for i, value in enumerate(flows)]
    terminal = raw["terminal"]
    if not isinstance(terminal, dict):
        raise ValuationError(path + ".terminal must be an object")
    kind = terminal.get("type")
    if kind == "perpetual":
        _object(terminal, path + ".terminal", {"type", "growth_rate", "notes"}, {"cash_flow_year_n_plus_1"})
        growth = _number(terminal["growth_rate"], path + ".terminal.growth_rate")
        if growth <= -1:
            raise ValuationError(path + ".terminal.growth_rate must be greater than -1")
        if rate <= growth:
            raise ValuationError(path + ": discount_rate must exceed perpetual growth_rate")
        normalized = {"type": kind, "growth_rate": growth, "notes": _text(terminal["notes"], path + ".terminal.notes")}
        if "cash_flow_year_n_plus_1" in terminal:
            normalized["cash_flow_year_n_plus_1"] = _number(
                terminal["cash_flow_year_n_plus_1"], path + ".terminal.cash_flow_year_n_plus_1", positive=True
            )
        elif flows[-1] <= 0:
            raise ValuationError(path + ": cannot perpetuitize a nonpositive last cash flow; supply a justified positive terminal cash flow or another terminal type")
    elif kind == "explicit":
        _object(terminal, path + ".terminal", {"type", "value_at_horizon", "notes"})
        normalized = {
            "type": kind,
            "value_at_horizon": _number(terminal["value_at_horizon"], path + ".terminal.value_at_horizon", minimum=0),
            "notes": _text(terminal["notes"], path + ".terminal.notes"),
        }
    elif kind == "none":
        _object(terminal, path + ".terminal", {"type", "notes"})
        normalized = {"type": kind, "notes": _text(terminal["notes"], path + ".terminal.notes")}
    else:
        raise ValuationError(path + ".terminal.type must be perpetual, explicit, or none")
    answer = {"label": label, "cash_flows": flows, "discount_rate": rate, "terminal": normalized}
    if "probability" in raw:
        answer["probability"] = _number(raw["probability"], path + ".probability", minimum=0, maximum=1)
    return answer


def validate_input(raw):
    required = {
        "schema_version", "company", "as_of", "currency", "money_scale", "share_scale",
        "cash_flow_basis", "discount_rate_basis", "share_count_model", "diluted_shares",
        "sbc_treatment", "cash_flow_notes", "asset_scope", "bridge", "base_scenario", "scenarios",
    }
    _object(raw, "input", required, {"current_price", "margin_of_safety"})
    if type(raw["schema_version"]) is not int or raw["schema_version"] != 1:
        raise ValuationError("schema_version must be integer 1")
    answer = dict(raw)
    _text(raw["company"], "company")
    date = _text(raw["as_of"], "as_of")
    try:
        if datetime.date.fromisoformat(date).isoformat() != date:
            raise ValueError
    except ValueError:
        raise ValuationError("as_of must be an ISO date YYYY-MM-DD") from None
    if not isinstance(raw["currency"], str) or re.fullmatch(r"[A-Z]{3}", raw["currency"]) is None:
        raise ValuationError("currency must be a three-letter uppercase code")
    for key in ("money_scale", "share_scale"):
        if _text(raw[key], key) not in SCALES:
            raise ValuationError(key + " must be units, thousands, millions, or billions")
    if raw["money_scale"] != raw["share_scale"]:
        raise ValuationError("money_scale and share_scale must match; otherwise per-share units are wrong")
    basis = raw["cash_flow_basis"]
    if basis not in ("FCFF", "FCFE"):
        raise ValuationError("cash_flow_basis must be FCFF or FCFE")
    expected_rate = "WACC" if basis == "FCFF" else "cost_of_equity"
    if raw["discount_rate_basis"] != expected_rate:
        raise ValuationError(basis + " requires discount_rate_basis=" + expected_rate)
    if raw["share_count_model"] != "constant":
        raise ValuationError("Only constant diluted shares are supported; dynamic dilution needs a separate model")
    answer["diluted_shares"] = _number(raw["diluted_shares"], "diluted_shares", positive=True)
    if raw["sbc_treatment"] != "economic_cost_in_cash_flows":
        raise ValuationError("sbc_treatment must be economic_cost_in_cash_flows; do not add back SBC without a dilution model")
    _object(raw["cash_flow_notes"], "cash_flow_notes", {"normalization", "reinvestment"})
    for key, value in raw["cash_flow_notes"].items():
        _text(value, "cash_flow_notes." + key)
    _object(raw["asset_scope"], "asset_scope", {"excess_cash_excluded", "nonoperating_assets_excluded"})
    for key, value in raw["asset_scope"].items():
        _boolean(value, "asset_scope." + key)
    _object(raw["bridge"], "bridge", {"debt", "preferred", "noncontrolling_interests", "excess_cash", "nonoperating_assets", "notes"})
    bridge = {key: _number(value, "bridge." + key, minimum=0) for key, value in raw["bridge"].items() if key != "notes"}
    bridge["notes"] = _text(raw["bridge"]["notes"], "bridge.notes")
    if basis == "FCFE" and any(bridge[key] != 0 for key in ("debt", "preferred", "noncontrolling_interests")):
        raise ValuationError("FCFE is already common-equity cash flow; debt, preferred and noncontrolling_interests bridge deductions must all be zero")
    for amount, flag in (("excess_cash", "excess_cash_excluded"), ("nonoperating_assets", "nonoperating_assets_excluded")):
        if bridge[amount] != 0 and not raw["asset_scope"][flag]:
            raise ValuationError("bridge." + amount + " can be added only if explicitly excluded from forecast and terminal values")
    answer["bridge"] = bridge
    scenarios = raw["scenarios"]
    if not isinstance(scenarios, list) or not scenarios:
        raise ValuationError("scenarios must be a nonempty array")
    answer["scenarios"] = [_scenario(value, "scenarios[" + str(i) + "]") for i, value in enumerate(scenarios)]
    labels = [scenario["label"] for scenario in answer["scenarios"]]
    if len(set(labels)) != len(labels):
        raise ValuationError("Scenario labels must be unique")
    if len({len(scenario["cash_flows"]) for scenario in answer["scenarios"]}) != 1:
        raise ValuationError("All scenarios must use the same explicit annual horizon")
    _text(raw["base_scenario"], "base_scenario")
    if raw["base_scenario"] not in labels:
        raise ValuationError("base_scenario must match one scenario label")
    supplied = ["probability" in scenario for scenario in answer["scenarios"]]
    if any(supplied) and not all(supplied):
        raise ValuationError("Provide user probabilities for all scenarios or none")
    if all(supplied) and not math.isclose(_sum([scenario["probability"] for scenario in answer["scenarios"]], "probabilities"), 1.0, rel_tol=0, abs_tol=1e-9):
        raise ValuationError("User-provided scenario probabilities must sum to 1 within 1e-9")
    if "current_price" in raw:
        answer["current_price"] = _number(raw["current_price"], "current_price", positive=True)
    if "margin_of_safety" in raw:
        answer["margin_of_safety"] = _number(raw["margin_of_safety"], "margin_of_safety", minimum=0, maximum=1)
    return answer


def _price_metrics(per_share, model):
    answer = {"margin_of_safety_at_current_price": None, "upside_to_value": None, "purchase_price_at_requested_margin": None}
    if per_share <= 0:
        return answer
    if "current_price" in model:
        price = model["current_price"]
        answer["margin_of_safety_at_current_price"] = _result(1 - price / per_share, "margin of safety")
        answer["upside_to_value"] = _result(per_share / price - 1, "upside")
    if "margin_of_safety" in model:
        answer["purchase_price_at_requested_margin"] = _result(per_share * (1 - model["margin_of_safety"]), "purchase threshold")
    return answer


def _evaluate_scenario(scenario, model):
    rate = scenario["discount_rate"]
    flows = scenario["cash_flows"]
    horizon = len(flows)
    pv_flows = [_result(flow * (1 + rate) ** (-year), "discounted cash flow") for year, flow in enumerate(flows, 1)]
    pv_forecast = _sum(pv_flows, "PV forecast")
    terminal = scenario["terminal"]
    next_flow = None
    method = "not_applicable"
    if terminal["type"] == "perpetual":
        if "cash_flow_year_n_plus_1" in terminal:
            next_flow = terminal["cash_flow_year_n_plus_1"]
            method = "explicit_year_n_plus_1_cash_flow"
        else:
            next_flow = _result(flows[-1] * (1 + terminal["growth_rate"]), "year n+1 cash flow")
            method = "last_forecast_cash_flow_times_one_plus_g"
        if next_flow <= 0:
            raise ValuationError("A perpetual terminal value requires a positive year n+1 cash flow")
        terminal_value = _result(next_flow / (rate - terminal["growth_rate"]), "terminal value")
    elif terminal["type"] == "explicit":
        terminal_value = terminal["value_at_horizon"]
    else:
        terminal_value = 0.0
    pv_terminal = _result(terminal_value * (1 + rate) ** (-horizon), "PV terminal")
    value = _sum([pv_forecast, pv_terminal], "cash-flow value")
    bridge = model["bridge"]
    adjustments = [bridge["excess_cash"], bridge["nonoperating_assets"]]
    if model["cash_flow_basis"] == "FCFF":
        adjustments += [-bridge["debt"], -bridge["preferred"], -bridge["noncontrolling_interests"]]
    equity = _sum([value] + adjustments, "equity residual")
    per_share = _result(equity / model["diluted_shares"], "equity value per share")
    answer = {
        "label": scenario["label"], "horizon_years": horizon, "discount_rate": rate,
        "terminal_type": terminal["type"], "terminal_growth_rate": terminal.get("growth_rate"),
        "terminal_cash_flow_method": method, "terminal_cash_flow_year_n_plus_1": next_flow,
        "pv_annual_cash_flows": pv_flows, "pv_forecast": pv_forecast,
        "terminal_value_at_horizon": terminal_value, "pv_terminal": pv_terminal,
        "terminal_share_of_cash_flow_value": _result(pv_terminal / value, "terminal share") if value > 0 else None,
        "cash_flow_value": value,
        "operating_value": value if model["cash_flow_basis"] == "FCFF" else None,
        "operating_value_per_share": _result(value / model["diluted_shares"], "operating value per share") if model["cash_flow_basis"] == "FCFF" else None,
        "equity_bridge_net_adjustment": _sum(adjustments, "bridge adjustment"),
        "equity_value": equity, "equity_value_per_share": per_share,
        "warnings": [],
    }
    if equity <= 0:
        answer["warnings"].append("Nonpositive modeled equity residual; this is not a negative market-price prediction or a shareholder payment obligation. Price metrics are undefined.")
    if value > 0 and pv_terminal > value:
        answer["warnings"].append("Terminal share exceeds 100% because the explicit forecast has negative net present value.")
    answer.update(_price_metrics(per_share, model))
    if "probability" in scenario:
        answer["user_probability"] = scenario["probability"]
    return answer


def calculate(raw, sensitivity=False):
    model = validate_input(raw)
    scenarios = [_evaluate_scenario(scenario, model) for scenario in model["scenarios"]]
    answer = {
        "schema_version": 1, "company": model["company"], "as_of": model["as_of"],
        "currency": model["currency"], "money_scale": model["money_scale"], "share_scale": model["share_scale"],
        "per_share_unit": model["currency"] + " per share", "cash_flow_basis": model["cash_flow_basis"],
        "discount_rate_basis": model["discount_rate_basis"], "discounting": "end_of_each_year",
        "diluted_shares": model["diluted_shares"], "share_count_model": "constant",
        "sbc_treatment": model["sbc_treatment"], "cash_flow_notes": model["cash_flow_notes"],
        "asset_scope": model["asset_scope"], "bridge": model["bridge"],
        "current_price": model.get("current_price"), "requested_margin_of_safety": model.get("margin_of_safety"),
        "scenario_assumptions": model["scenarios"], "scenarios": scenarios,
        "limitations": ["Conditional arithmetic, not a return forecast or recommendation.", "Cash flows must already include all required reinvestment and the economic cost of SBC.", "No automatic research, probabilities, currency conversion, dynamic dilution, or personal suitability assessment."],
    }
    if all("probability" in scenario for scenario in model["scenarios"]):
        nonpositive = [result["label"] for result in scenarios if result["equity_value"] <= 0]
        if nonpositive:
            answer["probability_weighting"] = {
                "status": "suppressed",
                "affected_scenarios": nonpositive,
                "reason": "At least one scenario has a nonpositive raw equity residual. Averaging it as a negative common-share value would imply an unsupported liability/option model. Review the scenario residuals; no weighted valuation or price metrics are reported.",
            }
        else:
            weighted = {}
            for field in ("pv_forecast", "pv_terminal", "cash_flow_value", "equity_value", "equity_value_per_share"):
                weighted[field] = _sum([result[field] * scenario["probability"] for result, scenario in zip(scenarios, model["scenarios"])], "weighted " + field)
            weighted["probability_source"] = "user_supplied; no probabilities inferred"
            weighted.update(_price_metrics(weighted["equity_value_per_share"], model))
            answer["probability_weighted_valuation"] = weighted
    if sensitivity:
        base = next(scenario for scenario in model["scenarios"] if scenario["label"] == model["base_scenario"])
        if base["terminal"]["type"] != "perpetual":
            raise ValuationError("r/g sensitivity requires the chosen base_scenario to use a perpetual terminal value")
        rates = [base["discount_rate"] + delta for delta in (-0.01, 0, 0.01)]
        growths = [base["terminal"]["growth_rate"] + delta for delta in (-0.005, 0, 0.005)]
        cells = []
        for rate in rates:
            for growth in growths:
                raw_cell = dict(base, discount_rate=rate, terminal=dict(base["terminal"], growth_rate=growth))
                cell = {"discount_rate": rate, "growth_rate": growth}
                try:
                    result = _evaluate_scenario(_scenario(raw_cell, "sensitivity"), model)
                    cell.update({"status": "ok", "equity_value_per_share": result["equity_value_per_share"], "terminal_cash_flow_year_n_plus_1": result["terminal_cash_flow_year_n_plus_1"]})
                except ValuationError as error:
                    cell.update({"status": "invalid", "reason": str(error)})
                cells.append(cell)
        answer["sensitivity"] = {
            "base_scenario": base["label"], "discount_rates": rates, "growth_rates": growths,
            "terminal_cash_flow_method": next(result["terminal_cash_flow_method"] for result in scenarios if result["label"] == base["label"]),
            "held_constant": "Forecast cash flows, bridge and diluted shares; explicit n+1 cash flow stays fixed if provided, otherwise it is recomputed with g.",
            "cells": cells,
        }
    return answer


def parse_json(text):
    def reject_constant(value):
        raise ValuationError("JSON contains nonfinite constant " + value)

    def unique_keys(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValuationError("Duplicate JSON object key: " + key)
            result[key] = value
        return result

    try:
        return json.loads(text, parse_constant=reject_constant, object_pairs_hook=unique_keys)
    except ValuationError:
        raise
    except ValueError as error:
        raise ValuationError("Invalid JSON: " + str(error)) from None


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input_json", help="JSON model; see references/calculator-methods.md")
    parser.add_argument("--sensitivity", action="store_true", help="Evaluate a 3x3 r/g grid for the named base scenario")
    args = parser.parse_args(argv)
    try:
        model = parse_json(Path(args.input_json).read_text(encoding="utf-8"))
        result = calculate(model, sensitivity=args.sensitivity)
        print(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False))
        return 0
    except (ValuationError, OSError, UnicodeError, OverflowError) as error:
        print(json.dumps({"error": str(error), "kind": "input_or_model_error"}, ensure_ascii=False), file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
