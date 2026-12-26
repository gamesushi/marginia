# Portfolios, Liquidity, and Permanent Loss

## Define the Scope

Analyze household assets, investable assets, brokerage accounts, and individual funds separately. Name the denominator for each percentage. A position's weight in Berkshire's Form 13F portfolio measures only its share of the reported securities.

A personal portfolio recommendation requires the investment horizon, upcoming expenses, emergency cash, debt and financing terms, income stability, existing assets, tax account types, currencies, and tolerable loss. If details are missing, start with the exposures in the accounts provided and identify the gaps.

## Conditions and Limits of Concentration

Buffett's 1993 letter distinguishes selective concentration by investors who understand the businesses from the diversification that suits most investors. His 2013 letter described specific instructions for a trust for his wife, with 90% in a low-cost S&P 500 fund and 10% in short-term government bonds. The allocation was specific to that trust and its circumstances. [1993 letter, Common Stock Investments, risk](https://www.berkshirehathaway.com/letters/1993.html), [2013 letter, Some Thoughts About Investing](https://www.berkshirehathaway.com/letters/2013ltr.pdf)

Berkshire has operating subsidiaries, insurance cash flows, scale, access to credit, and long-term capital that a typical brokerage account lacks. Insurance float comes with underwriting and claims obligations. Profitable underwriting can lower the cost of float, whose future cost and availability depend on the insurance business. Evaluate personal borrowing to buy stocks under its own terms and risks. [2009 letter, Insurance](https://www.berkshirehathaway.com/letters/2009ltr.pdf), [Owner's Manual, Principle 7 and financial philosophy](https://www.berkshirehathaway.com/ownman.pdf)

### Portfolio Review Sequence

1. Set aside enough liquid assets for known near-term expenses and emergencies. Use cash or equivalent liquidity for expenses with a fixed amount and date.
2. Identify the sources of permanent loss or forced selling first, including credit losses, debt maturities, margin calls, and shared risks across employment and investments.
3. Look through positions to issuers, sectors, revenue geography, currencies, financing, and common economic drivers.
4. Compare candidate assets with the opportunity costs of holding cash, paying down debt, and using diversified instruments.
5. Discuss weights last. Tie them to the amount the investor can afford to lose.

## Position-Sizing Constraints

This skill uses a simple scenario-based risk budget. If a position may contribute at most L to portfolio losses and its assumed loss in the scenario is d, use `w ≤ L/d` to check its maximum weight under that scenario. For example, L=2% and d=50% give w≤4%. Use this as a cap for the chosen scenario and allow for more severe outcomes and simultaneous losses across assets.

Positions can all pass individual checks while the portfolio still exceeds its loss limit. Put all gains and losses into the same scenario, such as a recession, interest-rate repricing, a credit squeeze, or a currency move, and check the total portfolio loss. A Value at Risk estimate requires evidence for its correlations and probabilities.

`HHI=Σw²` and `effective position count=1/HHI` describe concentration by weight. Ten companies exposed to the same driver can still produce substantial risk concentration. When the portfolio holds significant cash, assess concentration among securities as well.

Funds and ETFs may duplicate securities held directly. Report the date of the look-through analysis and any holdings it could not identify. Examine the underlying businesses of Berkshire and the underlying holdings of a broad-market fund.

## Price Volatility, Thesis Failure, and Selling

| Situation | What to check | Possible action |
|---|---|---|
| Price falls and operating evidence remains stable | New facts, valuation, and room in the portfolio | Hold, keep researching, or add if the conditions support it |
| Price falls as the moat weakens | Customer losses, competitive substitutes, and unit economics | Lower the valuation and revisit the original thesis |
| A strong business becomes very expensive | Prospective returns, after-tax opportunity cost, and concentration | Compare continuing to hold with trimming the position |
| Finances or integrity deteriorate | Priority of claims, financing, and credibility of disclosures | Prioritize limiting permanent loss and review whether to exit |
| Household cash needs change | Upcoming obligations, liquidity, taxes, and fees | Adjust the portfolio to meet cash needs when they fall due |

Revise long-term value estimates when the underlying evidence changes. Revisit the original decision regardless of entry price or sunk cost. Base rebalancing on fundamentals, taxes, transaction costs, and risk.

## Interpreting Form 13F

Covered institutions generally file with the SEC within 45 days after quarter-end, subject to applicable filing-day rules for holidays. Short positions are excluded and cannot be netted against long positions. Some confidential positions may appear later in amended filings. [SEC Form 13F FAQ, Q25, Q41, Q52–58](https://www.sec.gov/rules-regulations/staff-guidance/frequently-asked-questions-about-form-13f)

Check each filing for the following.

- Filing entity, CIK, report period, filing date, whether it is an original or amended filing, and whether the information table is complete.
- Security class, CUSIP, share count, put or call designation, and units of value. The reporting units changed beginning in 2023, so read the filing's column heading before interpreting its market values.
- The price and share-count contributions to changes in reported market value, and whether splits or mergers affected quantities.
- Exposures the filing cannot fully reconstruct, including cash, Treasury securities, unlisted subsidiaries, certain foreign-listed securities, liabilities, and shorts.
- Whether securities of foreign companies qualify. Eligible U.S.-listed ADRs may be reportable. Consult the Section 13(f) securities list.
- Limits on inference. Public information tables do not establish execution prices, exact trade dates, current balances, motives, or the manager responsible.

If the user wants to copy the latest Form 13F positions, establish the evidentiary limits and the denominator before assessing suitability. Distinguish the holdings' as-of date from the filing date.

## Stress Test Output

Use the script with [portfolio-example.json](../assets/portfolio-example.json). Enter market values in a common base currency. Apply the price shock in local currency and specify the currency shock separately. `Combined change=(1+price shock)×(1+FX shock)−1`. For currency-hedged holdings, incorporate the actual hedge before applying any residual currency shock.

The script handles directly listed positions with nonnegative values and no leverage. Model options, shorts, margin, complex fund holdings, and personal liabilities separately. Identify any uncovered risks explicitly.
