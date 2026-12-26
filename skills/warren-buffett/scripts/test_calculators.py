#!/usr/bin/env python3
"""Financial invariants and CLI contracts; run with Python 3.9+ unittest."""

import copy
import json
import math
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import portfolio
import valuation


ROOT = Path(__file__).resolve().parents[1]


def dcf_model():
    return {
        "schema_version": 1, "company": "Fictional Test Co", "as_of": "2026-12-01",
        "currency": "USD", "money_scale": "millions", "share_scale": "millions",
        "cash_flow_basis": "FCFF", "discount_rate_basis": "WACC",
        "share_count_model": "constant", "diluted_shares": 10,
        "sbc_treatment": "economic_cost_in_cash_flows",
        "cash_flow_notes": {"normalization": "Fictional, normalized tax-paid operating cash flows.", "reinvestment": "All reinvestment and SBC economic costs are already deducted."},
        "asset_scope": {"excess_cash_excluded": True, "nonoperating_assets_excluded": True},
        "bridge": {"debt": 100, "preferred": 0, "noncontrolling_interests": 0, "excess_cash": 50, "nonoperating_assets": 0, "notes": "All hypothetical; cash and cash earnings excluded from the forecast."},
        "base_scenario": "base", "current_price": 84, "margin_of_safety": 0.25,
        "scenarios": [{"label": "base", "cash_flows": [110], "discount_rate": 0.10, "terminal": {"type": "perpetual", "growth_rate": 0, "notes": "110 annual cash flow continues after reinvestment, forever."}}],
    }


def zero_bridge(model):
    for key in ("debt", "preferred", "noncontrolling_interests", "excess_cash", "nonoperating_assets"):
        model["bridge"][key] = 0
    return model


def portfolio_model():
    return {
        "schema_version": 1, "portfolio": "Fictional Test Portfolio", "as_of": "2026-12-01",
        "base_currency": "CAD", "value_scale": "units", "position_model": "long_only_unlevered",
        "liabilities_included": False, "scope_notes": "Listed assets only; personal liabilities are excluded.",
        "positions": [
            {"label": "Cash", "value": 100, "currency": "CAD", "asset_class": "cash", "sector": "cash"},
            {"label": "US Stock", "value": 100, "currency": "USD", "asset_class": "equity", "sector": "consumer", "risk_factors": ["consumer", "usd-pricing"]},
        ],
        "scenarios": [{"label": "stress", "price_shocks": {"Cash": 0, "US Stock": -0.2}, "fx_shocks": {"USD": -0.1}, "notes": "Local stock price -20%; USD value in CAD -10%."}],
    }


class ValuationTests(unittest.TestCase):
    def test_exact_dcf_bridge_and_distinct_price_metrics(self):
        result = valuation.calculate(dcf_model())["scenarios"][0]
        self.assertAlmostEqual(result["pv_forecast"], 100)
        self.assertAlmostEqual(result["pv_terminal"], 1000)
        self.assertAlmostEqual(result["operating_value"], 1100)
        self.assertAlmostEqual(result["equity_value"], 1050)
        self.assertAlmostEqual(result["equity_value_per_share"], 105)
        self.assertAlmostEqual(result["terminal_share_of_cash_flow_value"], 10 / 11)
        self.assertAlmostEqual(result["margin_of_safety_at_current_price"], 0.2)
        self.assertAlmostEqual(result["upside_to_value"], 0.25)
        self.assertAlmostEqual(result["purchase_price_at_requested_margin"], 78.75)

    def test_end_year_discounting_without_terminal(self):
        model = zero_bridge(dcf_model())
        model["scenarios"][0]["cash_flows"] = [110, 121]
        model["scenarios"][0]["terminal"] = {"type": "none", "notes": "Finite two-year asset, no residual."}
        result = valuation.calculate(model)["scenarios"][0]
        self.assertAlmostEqual(result["pv_forecast"], 200)
        self.assertEqual(result["pv_terminal"], 0)
        self.assertAlmostEqual(result["equity_value_per_share"], 20)

    def test_explicit_terminal_is_at_horizon(self):
        model = zero_bridge(dcf_model())
        model["scenarios"][0]["cash_flows"] = [110, 0]
        model["scenarios"][0]["terminal"] = {"type": "explicit", "value_at_horizon": 121, "notes": "Additional net liquidation proceeds at year 2."}
        result = valuation.calculate(model)["scenarios"][0]
        self.assertAlmostEqual(result["pv_forecast"], 100)
        self.assertAlmostEqual(result["pv_terminal"], 100)
        self.assertAlmostEqual(result["equity_value_per_share"], 20)

    def test_fcfe_rejects_debt_preferred_and_nci_double_count(self):
        for field in ("debt", "preferred", "noncontrolling_interests"):
            with self.subTest(field=field):
                model = zero_bridge(dcf_model())
                model["cash_flow_basis"] = "FCFE"
                model["discount_rate_basis"] = "cost_of_equity"
                model["bridge"][field] = 1
                with self.assertRaisesRegex(valuation.ValuationError, "already common-equity"):
                    valuation.calculate(model)

    def test_fcfe_has_no_enterprise_value_label(self):
        model = zero_bridge(dcf_model())
        model["cash_flow_basis"] = "FCFE"
        model["discount_rate_basis"] = "cost_of_equity"
        result = valuation.calculate(model)["scenarios"][0]
        self.assertAlmostEqual(result["equity_value"], 1100)
        self.assertIsNone(result["operating_value"])

    def test_discount_basis_and_units_must_match(self):
        for key, value, pattern in (
            ("discount_rate_basis", "cost_of_equity", "requires"),
            ("share_scale", "units", "must match"),
            ("money_scale", "unknown", "must be units"),
        ):
            with self.subTest(key=key):
                model = dcf_model()
                model[key] = value
                with self.assertRaisesRegex(valuation.ValuationError, pattern):
                    valuation.calculate(model)

    def test_scaling_money_and_shares_preserves_price(self):
        model = dcf_model()
        expected = valuation.calculate(model)["scenarios"][0]["equity_value_per_share"]
        model["money_scale"] = model["share_scale"] = "units"
        model["diluted_shares"] *= 1_000_000
        model["scenarios"][0]["cash_flows"] = [110_000_000]
        for key in ("debt", "preferred", "noncontrolling_interests", "excess_cash", "nonoperating_assets"):
            model["bridge"][key] *= 1_000_000
        self.assertAlmostEqual(valuation.calculate(model)["scenarios"][0]["equity_value_per_share"], expected)

    def test_nonpositive_equity_does_not_produce_margin_or_target(self):
        model = dcf_model()
        model["bridge"]["excess_cash"] = 0
        model["scenarios"][0]["cash_flows"] = [0]
        model["scenarios"][0]["terminal"] = {"type": "none", "notes": "No recoverable residual."}
        result = valuation.calculate(model)["scenarios"][0]
        self.assertEqual(result["equity_value"], -100)
        self.assertIsNone(result["margin_of_safety_at_current_price"])
        self.assertIsNone(result["upside_to_value"])
        self.assertIsNone(result["purchase_price_at_requested_margin"])
        self.assertTrue(result["warnings"])

    def test_no_probabilities_are_inferred(self):
        result = valuation.calculate(dcf_model())
        self.assertNotIn("probability_weighted_valuation", result)
        self.assertNotIn("user_probability", result["scenarios"][0])

    def test_weighted_value_requires_explicit_complete_probabilities(self):
        model = zero_bridge(dcf_model())
        model["scenarios"][0]["terminal"] = {"type": "none", "notes": "One-year asset."}
        model["scenarios"][0]["probability"] = 0.25
        second = copy.deepcopy(model["scenarios"][0])
        second.update(label="other", cash_flows=[220], probability=0.75)
        model["scenarios"].append(second)
        result = valuation.calculate(model)
        self.assertAlmostEqual(result["probability_weighted_valuation"]["equity_value_per_share"], 17.5)
        del model["scenarios"][1]["probability"]
        with self.assertRaisesRegex(valuation.ValuationError, "all scenarios or none"):
            valuation.calculate(model)
        model["scenarios"][1]["probability"] = 0.5
        with self.assertRaisesRegex(valuation.ValuationError, "sum to 1"):
            valuation.calculate(model)

    def test_perpetuity_rate_and_cash_flow_domains(self):
        mutations = [
            ("discount_rate", 0), ("growth_rate", 0.10), ("growth_rate", -1),
            ("cash_flow_year_n_plus_1", 0), ("cash_flow_year_n_plus_1", -10),
            ("cash_flows", [-1]), ("cash_flows", [0]),
        ]
        for key, value in mutations:
            with self.subTest(key=key, value=value):
                model = dcf_model()
                target = model["scenarios"][0] if key in ("discount_rate", "cash_flows") else model["scenarios"][0]["terminal"]
                target[key] = value
                with self.assertRaises(valuation.ValuationError):
                    valuation.calculate(model)

    def test_weighting_suppressed_when_any_equity_residual_is_nonpositive(self):
        model = zero_bridge(dcf_model())
        model["scenarios"][0]["probability"] = 0.75
        second = copy.deepcopy(model["scenarios"][0])
        second.update(label="failure", cash_flows=[-110], probability=0.25)
        second["terminal"] = {"type": "none", "notes": "Stress deficit, not a negative share-price forecast."}
        model["scenarios"].append(second)
        result = valuation.calculate(model)
        self.assertAlmostEqual(result["scenarios"][1]["equity_value"], -100)
        self.assertNotIn("probability_weighted_valuation", result)
        self.assertEqual(result["probability_weighting"]["status"], "suppressed")
        self.assertEqual(result["probability_weighting"]["affected_scenarios"], ["failure"])

    def test_negative_forecast_requires_explicit_positive_terminal_anchor(self):
        model = zero_bridge(dcf_model())
        model["scenarios"][0]["cash_flows"] = [-11]
        model["scenarios"][0]["terminal"]["cash_flow_year_n_plus_1"] = 11
        result = valuation.calculate(model)["scenarios"][0]
        self.assertAlmostEqual(result["pv_forecast"], -10)
        self.assertAlmostEqual(result["pv_terminal"], 100)
        self.assertGreater(result["terminal_share_of_cash_flow_value"], 1)
        self.assertTrue(result["warnings"])

    def test_sensitivity_preserves_terminal_cash_flow_method(self):
        for explicit in (False, True):
            with self.subTest(explicit=explicit):
                model = dcf_model()
                if explicit:
                    model["scenarios"][0]["terminal"]["cash_flow_year_n_plus_1"] = 123
                cells = valuation.calculate(model, sensitivity=True)["sensitivity"]["cells"]
                self.assertEqual(len(cells), 9)
                for cell in cells:
                    self.assertEqual(cell["status"], "ok")
                    expected = 123 if explicit else 110 * (1 + cell["growth_rate"])
                    self.assertAlmostEqual(cell["terminal_cash_flow_year_n_plus_1"], expected)

    def test_sensitivity_reports_invalid_cells_without_inventing_values(self):
        model = dcf_model()
        model["scenarios"][0]["discount_rate"] = 0.01
        model["scenarios"][0]["terminal"]["growth_rate"] = 0.009
        cells = valuation.calculate(model, sensitivity=True)["sensitivity"]["cells"]
        invalid = [cell for cell in cells if cell["status"] == "invalid"]
        self.assertTrue(invalid)
        self.assertTrue(any(cell["status"] == "ok" for cell in cells))
        self.assertTrue(all("equity_value_per_share" not in cell for cell in invalid))
        model["scenarios"][0]["terminal"] = {"type": "none", "notes": "No residual."}
        with self.assertRaisesRegex(valuation.ValuationError, "perpetual terminal"):
            valuation.calculate(model, sensitivity=True)

    def test_scenarios_have_unique_labels_and_equal_horizons(self):
        model = dcf_model()
        model["scenarios"].append(copy.deepcopy(model["scenarios"][0]))
        with self.assertRaisesRegex(valuation.ValuationError, "unique"):
            valuation.calculate(model)
        model["scenarios"][1]["label"] = "other"
        model["scenarios"][1]["cash_flows"].append(110)
        with self.assertRaisesRegex(valuation.ValuationError, "same explicit annual horizon"):
            valuation.calculate(model)

    def test_nonfinite_and_boolean_inputs_are_rejected(self):
        for invalid in (float("nan"), float("inf"), -float("inf"), True, False):
            for field in ("flow", "rate", "shares", "debt"):
                with self.subTest(value=invalid, field=field):
                    model = dcf_model()
                    if field == "flow":
                        model["scenarios"][0]["cash_flows"][0] = invalid
                    elif field == "rate":
                        model["scenarios"][0]["discount_rate"] = invalid
                    elif field == "shares":
                        model["diluted_shares"] = invalid
                    else:
                        model["bridge"]["debt"] = invalid
                    with self.assertRaises(valuation.ValuationError):
                        valuation.calculate(model)

    def test_dynamic_dilution_and_sbc_addback_are_not_silently_accepted(self):
        for key, value in (("share_count_model", "dynamic"), ("sbc_treatment", "add_back"), ("share_counts", [10, 12])):
            with self.subTest(key=key):
                model = dcf_model()
                model[key] = value
                with self.assertRaises(valuation.ValuationError):
                    valuation.calculate(model)

    def test_asset_bridge_requires_exclusion_from_cash_flows(self):
        for amount, flag in (("excess_cash", "excess_cash_excluded"), ("nonoperating_assets", "nonoperating_assets_excluded")):
            with self.subTest(amount=amount):
                model = dcf_model()
                model["bridge"][amount] = 20
                model["asset_scope"][flag] = False
                with self.assertRaisesRegex(valuation.ValuationError, "excluded"):
                    valuation.calculate(model)

    def test_price_margin_and_explicit_terminal_boundaries(self):
        for key, value in (("current_price", 0), ("current_price", -1), ("margin_of_safety", -0.1), ("margin_of_safety", 1.1)):
            with self.subTest(key=key, value=value):
                model = dcf_model()
                model[key] = value
                with self.assertRaises(valuation.ValuationError):
                    valuation.calculate(model)
        model = dcf_model()
        model["margin_of_safety"] = 1
        self.assertEqual(valuation.calculate(model)["scenarios"][0]["purchase_price_at_requested_margin"], 0)
        model["scenarios"][0]["terminal"] = {"type": "explicit", "value_at_horizon": -1, "notes": "Invalid."}
        with self.assertRaises(valuation.ValuationError):
            valuation.calculate(model)

    def test_json_parser_rejects_duplicates_and_nonfinite_literals(self):
        for text in ('{"rate":1,"rate":2}', '{"rate":NaN}', '{"rate":Infinity}', '{"rate":-Infinity}'):
            with self.subTest(text=text):
                with self.assertRaises(valuation.ValuationError):
                    valuation.parse_json(text)


class PortfolioTests(unittest.TestCase):
    def test_price_and_fx_are_multiplicative(self):
        result = portfolio.calculate(portfolio_model())["scenarios"][0]
        self.assertAlmostEqual(result["positions"][1]["combined_return"], -0.28)
        self.assertAlmostEqual(result["positions"][1]["ending_value"], 72)
        self.assertAlmostEqual(result["weighted_net_return"], -0.14)
        self.assertAlmostEqual(result["ending_value"], 172)
        self.assertAlmostEqual(result["pnl"], -28)
        self.assertAlmostEqual(result["loss_amount"], 28)

    def test_concentration_and_group_weights_include_explicit_cash(self):
        result = portfolio.calculate(portfolio_model())
        concentration = result["concentration"]
        self.assertAlmostEqual(concentration["top1_weight"], 0.5)
        self.assertAlmostEqual(concentration["top3_weight"], 1)
        self.assertAlmostEqual(concentration["hhi"], 0.5)
        self.assertAlmostEqual(concentration["effective_position_count"], 2)
        for field in ("sector_groups", "currency_groups", "asset_class_groups"):
            self.assertAlmostEqual(sum(group["weight"] for group in result[field].values()), 1)
            self.assertAlmostEqual(sum(group["value"] for group in result[field].values()), 200)

    def test_factor_exposures_are_explicitly_nonadditive(self):
        model = portfolio_model()
        model["positions"][0]["risk_factors"] = ["consumer", "usd-pricing"]
        groups = portfolio.calculate(model)["risk_factor_exposures"]
        self.assertTrue(groups["non_additive"])
        self.assertAlmostEqual(sum(group["weight"] for group in groups["groups"].values()), 2)

    def test_missing_or_unknown_price_shocks_are_rejected(self):
        for missing in (True, False):
            with self.subTest(missing=missing):
                model = portfolio_model()
                if missing:
                    del model["scenarios"][0]["price_shocks"]["Cash"]
                else:
                    model["scenarios"][0]["price_shocks"]["Unknown"] = 0
                with self.assertRaisesRegex(portfolio.PortfolioError, "exactly match"):
                    portfolio.calculate(model)

    def test_fx_requires_every_foreign_currency_and_no_unknowns(self):
        for shocks in ({}, {"USD": 0, "EUR": 0}, {"USD": 0, "CAD": 0.01}):
            with self.subTest(shocks=shocks):
                model = portfolio_model()
                model["scenarios"][0]["fx_shocks"] = shocks
                with self.assertRaises(portfolio.PortfolioError):
                    portfolio.calculate(model)

    def test_nonnegative_values_and_positive_total_required(self):
        model = portfolio_model()
        model["positions"][0]["value"] = -1
        with self.assertRaises(portfolio.PortfolioError):
            portfolio.calculate(model)
        for position in model["positions"]:
            position["value"] = 0
        with self.assertRaisesRegex(portfolio.PortfolioError, "greater than zero"):
            portfolio.calculate(model)

    def test_short_margin_options_and_liabilities_are_rejected(self):
        mutations = (("position_model", "margin"), ("liabilities_included", True), ("margin_balance", 100))
        for key, value in mutations:
            with self.subTest(key=key):
                model = portfolio_model()
                model[key] = value
                with self.assertRaises(portfolio.PortfolioError):
                    portfolio.calculate(model)
        model = portfolio_model()
        model["positions"][1]["asset_class"] = "option"
        with self.assertRaisesRegex(portfolio.PortfolioError, "unsupported"):
            portfolio.calculate(model)

    def test_nonfinite_boolean_and_below_total_loss_shocks_rejected(self):
        for invalid in (float("nan"), float("inf"), -float("inf"), True, False, -1.01):
            for field in ("price_shocks", "fx_shocks"):
                with self.subTest(value=invalid, field=field):
                    model = portfolio_model()
                    label = "US Stock" if field == "price_shocks" else "USD"
                    model["scenarios"][0][field][label] = invalid
                    with self.assertRaises(portfolio.PortfolioError):
                        portfolio.calculate(model)

    def test_total_loss_and_zero_price_shocks_are_explicit(self):
        model = portfolio_model()
        model["scenarios"][0]["price_shocks"]["US Stock"] = -1
        result = portfolio.calculate(model)["scenarios"][0]
        self.assertEqual(result["positions"][1]["ending_value"], 0)
        self.assertAlmostEqual(result["weighted_net_return"], -0.5)
        self.assertEqual(result["ending_value"], 100)

    def test_duplicate_positions_scenarios_and_risk_factors_rejected(self):
        for duplicate in ("position", "scenario", "risk_factor"):
            with self.subTest(duplicate=duplicate):
                model = portfolio_model()
                if duplicate == "position":
                    model["positions"].append(copy.deepcopy(model["positions"][0]))
                elif duplicate == "scenario":
                    model["scenarios"].append(copy.deepcopy(model["scenarios"][0]))
                else:
                    model["positions"][1]["risk_factors"] = ["same", "same"]
                with self.assertRaises(portfolio.PortfolioError):
                    portfolio.calculate(model)

    def test_json_parser_rejects_duplicates_nonfinite_and_numeric_booleans(self):
        for text in ('{"value":1,"value":2}', '{"value":NaN}', '{"value":Infinity}'):
            with self.subTest(text=text):
                with self.assertRaises(portfolio.PortfolioError):
                    portfolio.parse_json(text)
        for invalid in (float("nan"), float("inf"), True):
            model = portfolio_model()
            model["positions"][0]["value"] = invalid
            with self.assertRaises(portfolio.PortfolioError):
                portfolio.calculate(model)


class CommandLineTests(unittest.TestCase):
    def test_bundled_fictional_examples_produce_json(self):
        for name, flags in (("valuation", ["--sensitivity"]), ("portfolio", [])):
            with self.subTest(name=name):
                command = [sys.executable, "-B", str(ROOT / "scripts" / (name + ".py")), str(ROOT / "assets" / (name + "-example.json"))] + flags
                completed = subprocess.run(command, capture_output=True, text=True)
                self.assertEqual(completed.returncode, 0, completed.stderr)
                result = json.loads(completed.stdout)
                self.assertEqual(len(result["scenarios"]), 3)
                self.assertEqual(completed.stderr, "")
                if name == "valuation":
                    self.assertNotIn("probability_weighted_valuation", result)

    def test_invalid_cli_input_is_nonzero_json_error_without_output(self):
        with tempfile.TemporaryDirectory() as temporary:
            source = Path(temporary) / "invalid.json"
            source.write_text('{"schema_version":NaN}', encoding="utf-8")
            for name in ("valuation", "portfolio"):
                with self.subTest(name=name):
                    completed = subprocess.run([sys.executable, "-B", str(ROOT / "scripts" / (name + ".py")), str(source)], capture_output=True, text=True)
                    self.assertEqual(completed.returncode, 2)
                    self.assertEqual(completed.stdout, "")
                    self.assertIn("nonfinite", json.loads(completed.stderr)["error"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
