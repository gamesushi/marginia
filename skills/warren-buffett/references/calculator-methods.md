# Calculators for Valuation and Portfolio Stress Testing

## Contents

1. Running the calculators and shared conventions
2. Valuation inputs and the bridge to equity value
3. Valuation formulas, outputs, and sensitivity
4. Portfolio inputs, currency effects, and concentration
5. Tests and manual reverse valuation

## 1. Running the Calculators and Shared Conventions

Run these commands from the skill directory. The calculators require Python 3.9+ and use only its standard library.

```bash
python3 scripts/valuation.py assets/valuation-example.json
python3 scripts/valuation.py assets/valuation-example.json --sensitivity
python3 scripts/portfolio.py assets/portfolio-example.json
```

Copy the examples to the user's working directory and populate them with verified data. Keep real holdings outside the installation directory. The companies, portfolios, cash flows, quotes, and shocks in both examples are fictional teaching data. Choose assumptions based on the investment under review.

On success, the program writes JSON to standard output and exits with code 0. For input or model errors, it writes JSON to standard error and exits with code 2 without emitting partial results. Use `--help` for standard command-line help. The programs run offline, so provide the securities data, probabilities, and suitability information directly. The calculators have no trading functionality.

- Use finite JSON numbers for amounts and ratios. The calculators reject booleans in numeric fields, NaN, Infinity, numeric strings, unsupported extra fields, and duplicate JSON keys.
- Express percentages as decimals. Write 10% as 0.10 and a 20% decline as -0.20.
- Use YYYY-MM-DD for `as_of` and three uppercase letters for currency codes. The calculators validate the format only. Obtain exchange rates and check currency validity separately.
- Calculations use floating-point numbers and retain their precision. Round displayed results to reflect the reliability of the underlying data.
- The calculators check the structure and consistency of the declared assumptions. Verify financial statements, maintenance spending estimates, and actual fund leverage independently.

## 2. Valuation Inputs and the Bridge to Equity Value

Supply **annual cash flow forecasts after all required reinvestment**. The calculator takes these forecasts as input. Model growth explicitly, including the investment it requires. All scenarios must have the same explicit forecast horizon of 1–100 years and a unique name.

### Required Top-Level Fields

| Field | Meaning and constraints |
|---|---|
| `schema_version` | Integer 1 |
| `company`, `as_of`, `currency` | Company, valuation date, and currency of all monetary amounts and cash flows |
| `money_scale`, `share_scale` | `units`, `thousands`, `millions`, or `billions`. The scales must match |
| `cash_flow_basis` | Choose `FCFF` or `FCFE` explicitly |
| `discount_rate_basis` | Use `WACC` with `FCFF` and `cost_of_equity` with `FCFE` |
| `share_count_model` | Accepts only `constant` |
| `diluted_shares` | Positive, fixed diluted share count in `share_scale` units |
| `sbc_treatment` | Accepts only `economic_cost_in_cash_flows` |
| `cash_flow_notes` | Includes nonempty `normalization` and `reinvestment` notes |
| `asset_scope` | Explicitly declares whether excess cash, nonoperating assets, and the income from them are excluded |
| `bridge` | Complete bridge to equity value with notes. Enter every numeric field explicitly, including zero |
| `base_scenario` | Exact name of a scenario to use for sensitivity analysis |
| `scenarios` | Nonempty array of scenarios |

Dividing millions of dollars by millions of shares gives dollars per share. The quoted price remains in dollars per share and needs no further rescaling. The calculator rejects a mix such as millions of dollars and an unscaled share count.

**FCFF** uses after-tax cash flow before financing and after all operating reinvestment, discounted at WACC. Bridge operating value to common equity value. **FCFE** uses cash flow attributable to common equity after financing and allocations to preferred and noncontrolling interests, discounted at the cost of equity. Capture those claims only once in the cash flows.

**SBC and a constant share count.** Include the economic cost of stock-based compensation in the cash flows. Review any noncash add-back for its economic effect. A constant share count must be consistent with future share issuance, compensation, and repurchase assumptions. Use a separate model for a year-by-year dilution schedule. If the same stock awards drive SBC expense and a repurchase assumption intended to offset dilution, count the economic cost once.

### Bridge to Equity Value

The `asset_scope` object must contain two booleans, `excess_cash_excluded` and `nonoperating_assets_excluded`. Each flag states whether the relevant assets **and their income** are excluded from annual cash flows and terminal value. Add back an asset only if both it and its income are excluded.

Monetary fields in `bridge` use `money_scale`.

| Field | Treatment |
|---|---|
| `debt` | Total debt and consistently measured debt-like claims deducted under FCFF |
| `preferred` | Preferred equity deducted under FCFF |
| `noncontrolling_interests` | Value of noncontrolling interests deducted when FCFF includes a subsidiary's entire cash flow |
| `excess_cash` | Cash beyond operating needs that is unrestricted and excluded from cash flow value |
| `nonoperating_assets` | Other nonoperating assets excluded from cash flow value, measured at realizable value net of related costs |
| `notes` | Nonempty description of the valuation date, measurement basis, items included or excluded, and double-counting checks |

For FCFE, enter zero explicitly for the first three fields. Add the latter two amounts only when the original cash flows exclude the assets and their income. Verify each amount, including zero entries.

`debt` can include debt-like claims excluded from cash flows, such as a properly measured unfunded pension obligation. Break them out in `notes`. Check leases, pensions, litigation, taxes, and other claims individually and account for each once. Deducting a full lease liability can double count rent already included as an operating expense. If treating leases as financing, adjust cash flow, discount rate, and the equity bridge together. Use separate models for taxes, pensions, and bankruptcy distributions when those issues require detailed analysis.

### Required Fields for Each Scenario

Provide `label`, `cash_flows`, `discount_rate`, and `terminal`. Each entry in `cash_flows` is an **end-of-year** cash flow for years 1 through n and may be positive, zero, or negative. The `discount_rate` must be greater than zero.

| `terminal.type` | Other required fields | Constraints |
|---|---|---|
| `perpetual` | `growth_rate`, `notes` | g > -1 and r > g. `cash_flow_year_n_plus_1` is optional |
| `explicit` | `value_at_horizon`, `notes` | Nonnegative terminal value at the end of year n, in addition to that year's cash flow |
| `none` | `notes` | Zero terminal value. Explain the finite life, liquidation, or rationale for omitting residual value |

For a perpetuity the default is CF_(n+1)=CF_n×(1+g), which requires a positive cash flow in the final forecast year. Alternatively, supply a positive `cash_flow_year_n_plus_1` that is normalized and net of steady-state reinvestment. Explain the transition from the last forecast year to that level. The calculator requires a valid positive cash flow for the perpetuity instead of carrying negative cash flows forward. The `value_at_horizon` for an `explicit` terminal value is an amount at the end of the forecast. Exclude any liquidation proceeds already counted in annual cash flows.

### Optional Fields

- Top-level `current_price` is a positive per-share price in the same currency.
- Top-level `margin_of_safety` is the user's required discount to intrinsic value in the range [0,1]. Without it, the calculator omits a purchase price threshold.
- Scenario `probability` is supplied for every scenario or omitted from all of them. Each value must be in [0,1], and their sum must be within 1e-9 of 1. The calculator uses these inputs as supplied, without equal weighting, adjustment, or inference.

## 3. Valuation Formulas, Outputs, and Sensitivity

```text
PV_forecast = Σ CF_t / (1+r)^t, t=1...n
TV_n = CF_(n+1) / (r-g)                 # perpetual terminal value only
PV_terminal = TV_n / (1+r)^n
cash_flow_value = PV_forecast + PV_terminal
FCFF equity = cash_flow_value + excess_cash + nonoperating_assets
              - debt - preferred - noncontrolling_interests
FCFE equity = cash_flow_value + permitted excluded assets
equity_value_per_share = equity / diluted_shares
```

`operating_value` and `operating_value_per_share` are reported for FCFF. The latter gives operating value divided by the share count, before the bridge to common equity. Both fields are `null` for FCFE.

The calculator computes `terminal_share_of_cash_flow_value=PV_terminal/cash_flow_value` only for a positive denominator. When negative forecast net present value pushes the ratio above 100%, the calculator preserves the result and includes a warning.

For positive value per share V and price P, the calculator uses the following formulas.

```text
margin_of_safety_at_current_price = 1 - P/V
upside_to_value = V/P - 1
purchase_price_at_requested_margin = V × (1 - user-requested discount)
```

A price offering a 20% margin of safety has 25% upside to the same intrinsic value. If the price or requested discount is absent, the metrics that require it are `null`.

When `equity_value <= 0`, the calculator retains the raw equity residual for diagnosis and returns `null` for all price metrics. Treat a negative residual as a model result. Common shareholders have limited liability. Use a separate model for the value of limited liability as an option or for bankruptcy distributions.

The calculator outputs `probability_weighted_valuation` only if the user supplies a complete set of valid probabilities and every scenario's equity residual is positive. A nonpositive residual in any scenario suppresses the weighted valuation and prompts an explanation, since a negative residual cannot serve as a realized negative common share price. Interpret a valid weighted result as present value. Holding-period returns require a separate calculation.

### `--sensitivity`

For the named base scenario, the calculator runs a 3×3 grid with r varied by ±1 percentage point and g by ±0.5 percentage points. The base case must use a perpetual terminal value. Cells that violate conditions such as r>0, g>-1, or r>g are marked `invalid` without a numeric estimate.

Forecast cash flows, share count, and the equity bridge stay fixed. If supplied, year n+1 cash flow also stays fixed across the grid. Otherwise, each cell recalculates CF_n×(1+g) at that cell's g. This grid varies the inputs mathematically while holding the operating assumptions fixed. Build separate, internally consistent operating scenarios when changing g also changes the reinvestment needed.

## 4. Portfolio Inputs, Currency Effects, and Concentration

### Required Input Fields

Required top-level fields are `schema_version:1`, `portfolio`, `as_of`, `base_currency`, `value_scale`, `position_model`, `liabilities_included`, `scope_notes`, `positions`, and `scenarios`.

- Use the monetary scales described above for `value_scale`. `position_model` accepts only `long_only_unlevered`, and `liabilities_included` must explicitly be `false`. Model shorts, margin balances, options, and leveraged funds separately.
- Use `scope_notes` to identify assets covered and omitted items such as housing or personal liabilities. Interpret the output within that scope.
- Each position requires `label`, `value`, `currency`, `asset_class`, and `sector`. The optional `risk_factors` field is an array of unique labels.
- Use `value >= 0` for each position, a positive total value, and unique position names. All values must **already be in the base currency**.
- `currency` is the quote currency for this calculation. Report exposure to currencies through business revenues or assets separately.
- `asset_class` accepts only `equity`, `bond`, `cash`, `unlevered_fund`, `real_asset`, and `other_unlevered`.
- Enter cash as a separate position. The calculator uses only the assets it receives and never infers cash from unallocated weight.

### Each Stress Scenario

Provide a unique `label`, `price_shocks`, `fx_shocks`, and nonempty `notes`.

- `price_shocks` must cover **every** position exactly, including cash and positions with zero value. Enter 0 for unchanged positions. Unknown labels cause an error.
- `fx_shocks` must cover **every foreign currency** appearing in the holdings. The base currency may be omitted and defaults to 0. If supplied, it must be 0. Unknown currencies cause an error.
- Each shock must be at least -1 and finite. The calculation must remain within the finite numeric range.
- An FX shock is the change in the base-currency value of one unit of foreign currency. With CAD as the base, `USD:-0.10` means USD depreciates 10% against CAD.

```text
multiplier = (1 + local_price_shock) × (1 + fx_shock)
combined_return = multiplier - 1
ending_value = starting_value × multiplier
weighted_net_return = Σ initial_weight × combined_return
```

A 20% local price decline combined with a 10% decline in the currency produces a **−28%** return. Adding the shocks would give −30%, overstating the decline. Apply the shocks to the starting value already in the base currency. Use a separate total-return model to capture rebalancing, dividends, coupons, taxes, fees, or cash additions.

Each scenario reports results for each position, ending portfolio value, signed `pnl`, `weighted_net_return`, and a nonnegative `loss_amount=max(0,-pnl)`. A gain produces a loss amount of 0.

### Concentration and Grouping

```text
weight_i = value_i / total_value
HHI = Σ weight_i²
effective_position_count = 1 / HHI
```

HHI uses a 0–1 scale. Top1, Top3, HHI, and effective position count include all input positions and cash. Examine issuer overlaps, underlying fund holdings, and duplicated economic exposures separately. Interpret the effective count as a concentration measure. Assess independent drivers of risk and appropriate portfolio size separately.

Each breakdown by sector, quote currency, or asset class sums to the entire portfolio supplied. `risk_factor_exposures` can overlap. The output marks them as `non_additive:true`, and they can sum to more than 100%. Interpret them as exposures identified by labels. Statistical factor loadings, correlations, and probabilities require separate analysis. The calculator produces stress results rather than VaR, forecasts, or automated investment recommendations.

## 5. Tests and Manual Reverse Valuation

```bash
python3 -B scripts/test_calculators.py
```

You can also run `python3 -B -m unittest -v test_calculators` from the `scripts` directory. Tests cover DCFs that can be checked by hand, end-of-year discounting, double deduction of debt under FCFE, units, terminal value constraints, probabilities and nonpositive equity residuals, sensitivity conventions, multiplicative FX, missing shocks, nonfinite numbers, and error exit codes.

Use a worksheet that can be audited when estimating market-implied assumptions.

1. Fix the price, date, share count, equity bridge, cash flow basis, and a reasonable discount-rate range.
2. Solve for one operating variable at a time, such as volume growth or margin. Keep the other assumptions fixed for each run.
3. For each candidate value, rebuild revenues, costs, maintenance and growth spending, working capital, SBC, and terminal value.
4. Find the conditions under which the present value of equity approaches market capitalization. Show the range of solutions and sensitivity to other assumptions.
5. Check the result against competition, the size of the addressable market, returns on reinvestment, and the balance sheet.

Use this worksheet for reverse valuation. The calculator has no `--reverse-growth` option. A cash flow growth rate after reinvestment still requires evidence that the business can generate it. After calculating, revisit the evidence ledger, the case against the investment, and the user's constraints.
