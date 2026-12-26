#!/usr/bin/env python3
"""Long-only portfolio concentration and explicit price/FX stress; no forecasts or trading."""

import argparse
import datetime
import json
import math
import re
import sys
from pathlib import Path


class PortfolioError(ValueError):
    """Unsupported or inconsistent portfolio data."""


ASSET_CLASSES = {"equity", "bond", "cash", "unlevered_fund", "real_asset", "other_unlevered"}
SCALES = {"units", "thousands", "millions", "billions"}


def _object(value, path, required, optional=()):
    if not isinstance(value, dict):
        raise PortfolioError(path + " must be an object")
    missing = set(required) - set(value)
    extra = set(value) - set(required) - set(optional)
    if missing:
        raise PortfolioError(path + " is missing: " + ", ".join(sorted(missing)))
    if extra:
        raise PortfolioError(path + " has unsupported fields: " + ", ".join(sorted(map(str, extra))))
    return value


def _text(value, path):
    if not isinstance(value, str) or not value.strip():
        raise PortfolioError(path + " must be a nonempty string")
    return value


def _number(value, path, minimum=None):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise PortfolioError(path + " must be a finite number, not a boolean")
    try:
        number = float(value)
    except (OverflowError, ValueError):
        raise PortfolioError(path + " must be finite") from None
    if not math.isfinite(number):
        raise PortfolioError(path + " must be finite")
    if minimum is not None and number < minimum:
        raise PortfolioError(path + " must be at least " + str(minimum))
    return number


def _currency(value, path):
    if not isinstance(value, str) or re.fullmatch(r"[A-Z]{3}", value) is None:
        raise PortfolioError(path + " must be a three-letter uppercase currency code")
    return value


def _result(value, path):
    if not math.isfinite(value):
        raise PortfolioError(path + " overflowed; use financially meaningful finite inputs")
    return value


def _sum(values, path):
    try:
        return _result(math.fsum(values), path)
    except OverflowError:
        raise PortfolioError(path + " overflowed") from None


def validate_input(raw):
    _object(raw, "input", {
        "schema_version", "portfolio", "as_of", "base_currency", "value_scale",
        "position_model", "liabilities_included", "scope_notes", "positions", "scenarios",
    })
    if type(raw["schema_version"]) is not int or raw["schema_version"] != 1:
        raise PortfolioError("schema_version must be integer 1")
    _text(raw["portfolio"], "portfolio")
    date = _text(raw["as_of"], "as_of")
    try:
        if datetime.date.fromisoformat(date).isoformat() != date:
            raise ValueError
    except ValueError:
        raise PortfolioError("as_of must be YYYY-MM-DD") from None
    base_currency = _currency(raw["base_currency"], "base_currency")
    if _text(raw["value_scale"], "value_scale") not in SCALES:
        raise PortfolioError("value_scale must be units, thousands, millions, or billions")
    if raw["position_model"] != "long_only_unlevered":
        raise PortfolioError("Only long_only_unlevered positions are supported; shorts, margin, options and leveraged funds need another model")
    if raw["liabilities_included"] is not False:
        raise PortfolioError("liabilities_included must explicitly be false; this calculator does not model personal liabilities")
    _text(raw["scope_notes"], "scope_notes")
    positions = raw["positions"]
    if not isinstance(positions, list) or not positions:
        raise PortfolioError("positions must be a nonempty array; cash must be a separate explicit position")
    normalized_positions = []
    for i, position in enumerate(positions):
        path = "positions[" + str(i) + "]"
        _object(position, path, {"label", "value", "currency", "asset_class", "sector"}, {"risk_factors"})
        normalized = {
            "label": _text(position["label"], path + ".label"),
            "value": _number(position["value"], path + ".value", minimum=0),
            "currency": _currency(position["currency"], path + ".currency"),
            "asset_class": _text(position["asset_class"], path + ".asset_class"),
            "sector": _text(position["sector"], path + ".sector"),
        }
        if normalized["asset_class"] not in ASSET_CLASSES:
            raise PortfolioError(path + ".asset_class is unsupported; use equity, bond, cash, unlevered_fund, real_asset, or other_unlevered")
        if "risk_factors" in position:
            factors = position["risk_factors"]
            if not isinstance(factors, list):
                raise PortfolioError(path + ".risk_factors must be an array of unique labels")
            factors = [_text(factor, path + ".risk_factors") for factor in factors]
            if len(set(factors)) != len(factors):
                raise PortfolioError(path + ".risk_factors must not repeat a label")
            normalized["risk_factors"] = factors
        normalized_positions.append(normalized)
    labels = [position["label"] for position in normalized_positions]
    if len(set(labels)) != len(labels):
        raise PortfolioError("Position labels must be unique")
    total = _sum([position["value"] for position in normalized_positions], "total portfolio value")
    if total <= 0:
        raise PortfolioError("Total portfolio value must be greater than zero")
    currencies = {position["currency"] for position in normalized_positions}
    foreign_currencies = currencies - {base_currency}
    scenarios = raw["scenarios"]
    if not isinstance(scenarios, list) or not scenarios:
        raise PortfolioError("scenarios must be a nonempty array of explicit shocks")
    normalized_scenarios = []
    for i, scenario in enumerate(scenarios):
        path = "scenarios[" + str(i) + "]"
        _object(scenario, path, {"label", "price_shocks", "fx_shocks", "notes"})
        name = _text(scenario["label"], path + ".label")
        notes = _text(scenario["notes"], path + ".notes")
        prices = scenario["price_shocks"]
        if not isinstance(prices, dict):
            raise PortfolioError(path + ".price_shocks must map every position label to a local-price shock")
        if set(prices) != set(labels):
            missing = sorted(set(labels) - set(prices))
            extra = sorted(map(str, set(prices) - set(labels)))
            raise PortfolioError(path + ".price_shocks must exactly match position labels; missing=" + str(missing) + "; unknown=" + str(extra))
        prices = {label: _number(value, path + ".price_shocks." + label, minimum=-1) for label, value in prices.items()}
        fx = scenario["fx_shocks"]
        if not isinstance(fx, dict):
            raise PortfolioError(path + ".fx_shocks must explicitly cover every foreign pricing currency")
        missing = foreign_currencies - set(fx)
        extra = set(fx) - currencies - {base_currency}
        if missing or extra:
            raise PortfolioError(path + ".fx_shocks missing=" + str(sorted(missing)) + "; unknown=" + str(sorted(map(str, extra))))
        fx = {currency: _number(value, path + ".fx_shocks." + str(currency), minimum=-1) for currency, value in fx.items()}
        if base_currency in fx and fx[base_currency] != 0:
            raise PortfolioError(path + ".fx_shocks for the base currency must be exactly zero")
        fx[base_currency] = 0.0
        normalized_scenarios.append({"label": name, "price_shocks": prices, "fx_shocks": fx, "notes": notes})
    scenario_labels = [scenario["label"] for scenario in normalized_scenarios]
    if len(set(scenario_labels)) != len(scenario_labels):
        raise PortfolioError("Scenario labels must be unique")
    answer = dict(raw)
    answer["positions"] = normalized_positions
    answer["scenarios"] = normalized_scenarios
    return answer


def _groups(positions, total, key):
    labels = sorted({position[key] for position in positions})
    result = {}
    for label in labels:
        value = _sum([position["value"] for position in positions if position[key] == label], "group value")
        result[label] = {"value": value, "weight": value / total}
    return result


def calculate(raw):
    model = validate_input(raw)
    positions = model["positions"]
    total = _sum([position["value"] for position in positions], "total portfolio value")
    weights = [position["value"] / total for position in positions]
    sorted_weights = sorted(weights, reverse=True)
    hhi = _sum([weight * weight for weight in weights], "HHI")
    answer = {
        "schema_version": 1, "portfolio": model["portfolio"], "as_of": model["as_of"],
        "base_currency": model["base_currency"], "value_scale": model["value_scale"],
        "total_value": total, "position_model": "long_only_unlevered",
        "liabilities_included": False, "scope_notes": model["scope_notes"],
        "positions": [dict(position, weight=weight) for position, weight in zip(positions, weights)],
        "concentration": {
            "top1_weight": sorted_weights[0], "top3_weight": _sum(sorted_weights[:3], "top3 weight"),
            "hhi": hhi, "effective_position_count": 1 / hhi,
            "definition": "HHI=sum(weight^2), 0–1 scale, including all listed positions and explicit cash; no issuer or fund look-through.",
        },
        "sector_groups": _groups(positions, total, "sector"),
        "currency_groups": _groups(positions, total, "currency"),
        "asset_class_groups": _groups(positions, total, "asset_class"),
        "scenarios": [],
        "limitations": [
            "Initial values are already converted to the base currency; pricing currency is not full economic currency exposure.",
            "Shocks are user-specified local-price and FX changes, not forecasts, probabilities, VaR, or correlations.",
            "No automatic dividends, coupons, fees, taxes, rebalancing, personal liabilities, leverage, or fund look-through.",
            "Risk-factor labels may overlap; their sums are non-additive and are not factor betas.",
        ],
    }
    factors = sorted({factor for position in positions for factor in position.get("risk_factors", [])})
    if factors:
        groups = {}
        for factor in factors:
            value = _sum([position["value"] for position in positions if factor in position.get("risk_factors", [])], "factor exposure")
            groups[factor] = {"value": value, "weight": value / total}
        answer["risk_factor_exposures"] = {"non_additive": True, "groups": groups}
    for scenario in model["scenarios"]:
        outcomes = []
        for position, weight in zip(positions, weights):
            price_shock = scenario["price_shocks"][position["label"]]
            fx_shock = scenario["fx_shocks"][position["currency"]]
            multiplier = _result((1 + price_shock) * (1 + fx_shock), "combined price/FX multiplier")
            net_return = multiplier - 1
            ending_value = _result(position["value"] * multiplier, "stressed position value")
            outcomes.append({
                "label": position["label"], "starting_value": position["value"],
                "weight": weight, "local_price_shock": price_shock, "fx_shock": fx_shock,
                "combined_return": net_return, "ending_value": ending_value,
                "return_contribution": _result(weight * net_return, "return contribution"),
            })
        ending_value = _sum([outcome["ending_value"] for outcome in outcomes], "stressed portfolio value")
        pnl = _result(ending_value - total, "portfolio PnL")
        answer["scenarios"].append({
            "label": scenario["label"], "notes": scenario["notes"],
            "weighted_net_return": _sum([outcome["return_contribution"] for outcome in outcomes], "weighted net return"),
            "starting_value": total, "ending_value": ending_value, "pnl": pnl,
            "loss_amount": max(0.0, -pnl), "positions": outcomes,
        })
    return answer


def parse_json(text):
    def reject_constant(value):
        raise PortfolioError("JSON contains nonfinite constant " + value)

    def unique_keys(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise PortfolioError("Duplicate JSON object key: " + key)
            result[key] = value
        return result

    try:
        return json.loads(text, parse_constant=reject_constant, object_pairs_hook=unique_keys)
    except PortfolioError:
        raise
    except ValueError as error:
        raise PortfolioError("Invalid JSON: " + str(error)) from None


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input_json", help="JSON portfolio; see references/calculator-methods.md")
    args = parser.parse_args(argv)
    try:
        model = parse_json(Path(args.input_json).read_text(encoding="utf-8"))
        print(json.dumps(calculate(model), ensure_ascii=False, indent=2, allow_nan=False))
        return 0
    except (PortfolioError, OSError, UnicodeError, OverflowError) as error:
        print(json.dumps({"error": str(error), "kind": "input_or_model_error"}, ensure_ascii=False), file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
