# Accounting, Owner Earnings, and Valuation

## Contents

1. From financial statements to distributable cash
2. Business economics and growth
3. Choosing a valuation method
4. Scenarios, terminal value, and reverse valuation
5. Capital allocation and error checks

## 1. From Financial Statements to Distributable Cash

The appendix to Berkshire's 1986 letter defines owner earnings using reported earnings, appropriate noncash adjustments, and the capital spending needed to maintain the company's competitive position and unit volume. Include any additional working capital required to sustain operations. Maintenance spending is an estimate, so present owner earnings with a corresponding degree of precision. [1986 letter, Appendix, owner earnings discussion](https://www.berkshirehathaway.com/letters/1986.html)

Use this reconciliation as a research estimate outside the standard financial statement line items.

`Normalized owner earnings ≈ normalized net income attributable to the parent + justifiable noncash add-backs − maintenance capital expenditures − incremental working capital needed to sustain operations − recurring economic costs not yet captured`

For each adjustment, give the source, rationale, and a range from conservative to neutral assumptions.

| Item | What to check | Common errors |
|---|---|---|
| Net income | Separate operating results from investment revaluations, disposals, litigation, and cyclical effects | Excluding recurring charges labeled as restructuring |
| D&A | Distinguish economic depreciation, acquisition-related amortization, and actual asset consumption | Adding it all back or treating depreciation as maintenance spending |
| Capital expenditures | Cross-check the notes, capacity, equipment age, and peers | Ignoring spending because management labels it as growth |
| Working capital | Understand receivables, inventory, payables, prepayments, and contract liabilities | Deducting amounts already reflected in operating cash flow or mistaking delayed payments for an improvement |
| Stock-based compensation | Identify any expense in the starting figure and capture its economic cost or dilution once | Keeping the SBC add-back in operating cash flow while fixing the share count |
| Leases | Align the cash flow classification with the bridge to equity value | Deducting full rent and lease debt without adjusting the valuation |
| Acquisitions | Separate organic from acquired growth and capture the recurring investment needed to sustain it | Excluding all acquisition costs while projecting acquired growth indefinitely |

When the split between maintenance and growth capital expenditures is unavailable, estimate a range and cross-check it against total capital expenditures. Cover a full cycle for cyclical businesses. For financial businesses, start with the applicable industry methods.

### Consistent Treatment of Stock-Based Compensation

**Economic cost method.** Keep SBC expense in net income. When starting from operating cash flow, reverse any unwarranted SBC add-back. Use a reasonable current diluted share count and avoid counting the same dilution again in future years.

**Share count method.** Add SBC back to cash flows and model share issuance, vesting, exercise proceeds, repurchase costs, and ownership per share each year. Quantify the effect of dilution in the model.

The bundled scripts support the economic cost method with a constant share count. Use a separate model for complex options, convertible securities, and future dilution. SBC carries an economic cost even when it does not require a cash payment.

## 2. Business Economics and Growth

`ROIC = normalized after-tax operating profit / average invested operating capital`. Explain the treatment of goodwill, cost basis, negative working capital, and asset-light operations. Use separate evidence for future incremental returns.

`Incremental ROIC ≈ increase in normalized after-tax operating profit over several years / corresponding increase in invested capital`. Match the earnings and capital to the same economic projects and avoid timing mismatches from single-year observations.

In a steady state, use `g ≈ reinvestment rate × incremental ROIC` as a reasonableness check. Growth can destroy value if returns fall below the cost of capital. Buffett relates the value of growth to the capital it requires and the returns it earns. [1992 letter, Common Stock Investments, growth and value](https://www.berkshirehathaway.com/letters/1992.html)

Maintenance-level owner earnings measure the cash remaining after sustaining existing capacity. To project distributable cash flow, first deduct additional reinvestment for growth from normalized owner earnings, then account for changes in financing.

## 3. Choosing a Valuation Method

| Model | Cash flow and discount rate | Bridge to common equity |
|---|---|---|
| FCFE | Cash flow to common equity including interest, borrowing, and repayments, discounted at the required return on equity | Add only excluded net nonoperating assets. Deduct debt obligations once through the cash flows |
| FCFF | After-tax operating cash flow before financing, less operating reinvestment, discounted at a consistent WACC | Add excess cash and nonoperating assets. Deduct debt, preferred shares, noncontrolling interests, and claims excluded from cash flow |
| Dividend or residual income | Distributable earnings for capital-constrained businesses such as banks | Check regulatory capital, asset quality, and capital needs. Use a separate model |
| Sum of the parts | Model each business and show headquarters costs and cross-holdings separately | Count each cash balance, debt obligation, and cash flow once |
| Liquidation or asset value | Net realizable proceeds, time to realization, taxes, expenses, and priority claims | Check cash burn and catalysts before relying on a discount to book value |

If FCFE relies on ongoing borrowing, state the debt schedule and explain how financing will be available. Account for debt maturities when the projected equity cash flows omit repayments.

Match nominal cash flow with a nominal discount rate in the same currency. Keep real cash flows and discount rates on a consistent basis. The discount rate reflects assumptions about opportunity cost and risk. Select a rate supported by the case rather than assigning a uniform 10% to Buffett. Explain how each risk affects projected cash flow, the discount rate, or any valuation haircut to avoid double counting.

## 4. Scenarios, Terminal Value, and Reverse Valuation

Build downside, base, and upside scenarios with a coherent economic rationale. Align sales volume, pricing, margins, reinvestment, funding, and competition within each scenario. Weight scenarios only when their probabilities are defensible.

End-of-year discounting gives `V0 = Σ CFt/(1+r)^t + TVn/(1+r)^n`.

For a perpetuity, `TVn = CF(n+1)/(r−g)`, with `r>g`. Deduct reinvestment required for steady-state growth from CF(n+1). If the forecast ends during a recovery or a period of unusually high profits, specify the steady-state cash flow and explain the transition.

A finite forecast horizon suits businesses in decline, depleting resources, and temporary advantages. Explain any terminal value that dominates the valuation of a company with negative cash flows. The script supports zero terminal value or an explicit net recovery value at the end of the forecast.

Report a per-share range, the terminal value share, the sensitivity to assumptions, and the sources for the inputs. `Margin of safety = 1 − market price / intrinsic value`. `Upside = intrinsic value / market price − 1`. Margin of safety is undefined in this framework when intrinsic value is ≤0.

Reverse valuation asks what operating performance the current price implies. Translate those expectations into revenue, margins, investment, and market share, then check the evidence. A mathematical solution has economic meaning only if its growth and reinvestment assumptions are consistent.

## 5. Capital Allocation and Error Checks

Compare internal reinvestment, acquisitions, debt repayment, repurchases, dividends, and cash retention against the same opportunity costs. Assess after-tax returns, scale, execution risk, financing reliability, and per-share value. Holding cash can be the appropriate decision when alternatives offer weak returns.

For repurchases, examine the purchase price and remaining liquidity. Check whether the increase in earnings per share reflects an increase in value. For stock-funded acquisitions, compare the value of the shares issued with the value of the business acquired. [2022 letter, repurchases](https://www.berkshirehathaway.com/letters/2022ltr.pdf), [Owner's Manual, Principle 10](https://www.berkshirehathaway.com/ownman.pdf)

Before issuing a valuation, check each of the following.

- Are monetary amounts and share counts expressed at the same scale? Dividing millions of dollars by millions of shares gives dollars per share.
- Did you adjust operating cash flow, working capital, or maintenance spending twice? Did you omit or double count SBC?
- Does the cash add-back represent distributable excess cash? Did you account for restricted cash, cash needed in operations, and applicable taxes?
- Does the cash flow already include income from securities added separately in the bridge?
- Did you mix period-end, average, and diluted share counts? How much historical per-share growth came from repurchases?
- Did you extrapolate a cyclical peak, temporary tax rate, or unusually low investment?
- Does a slight change in terminal value drive the result? If so, reduce confidence and seek better evidence.

The formulas and thresholds in this chapter are research tools derived from public sources. Buffett's private valuation model is outside their scope.
