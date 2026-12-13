# Team 5195954: recommendation review

The manager confirmed that all three GW15 transfers came from MyFPL. Official public transfer history confirms Calvert-Lewin for Kostoulas, Barnes for Palmer, and Rudoni for Odegaard on 10 December 2026, with three transfers and no points hit. The supplied screenshot showed incoming players trailing outgoing players by 24 points. This is a live snapshot, not a final gameweek total.

The screenshot also shows 23 raw points across Trafford, Havertz and Bogle on the bench. Those points cannot simply be added to the starting score: a reserve goalkeeper can replace only the goalkeeper, a legal outfield formation must be retained, and some players were yet to play. The legal XI selector already maximised its supplied forecasts, including captaincy. Forecast quality, rather than a demonstrated illegal-formation bug, is the remaining concern.

All three incoming players had substantial minutes in the preceding five completed fixtures. Low minutes do not explain these particular transfers. The original pre-deadline per-player forecast snapshot is unavailable in this audit; today's form, injuries and official expected points cannot be substituted for it to claim an exact historical explanation.

## Changes

- Squad suggestions now call the same package engine as Weekly Plan, replacing a separate greedy selector.
- Shared incoming-player shortlists cover every position, premium forecasts and cheaper alternatives. Actionable incoming recommendations require recent completed-fixture evidence. Missing evidence produces an unavailable/check state rather than an invented recommendation.
- Compare legal XI plus captain against Hold; account for bank, club limits, confirmed selling-price checks on application, 0–5 free transfers and four points per extra transfer. The precautionary margin is one point per move plus two per paid move; packages must also pass the three-gameweek comparison. Package ranking deducts that margin, so an extra marginal free move does not win merely by using another transfer. This policy is a heuristic, not a calibrated probability of success.
- Availability now scales the official expected-points component consistently. A recent decline in minutes also reduces the official component and form contribution; low-minute players retain their underlying per-minute scoring. No forced hindsight swaps or captain changes.
- Recheck recent squad and incoming evidence before applying a local transfer. Prevent overlapping transfer checks, preserve valid recent evidence in local drafts, and invalidate stale evidence on failed refreshes.
- Future server decision journals retain per-player forecasts, evidence, package gains, hits and margins without replacing an existing pre-deadline record. Local Squad logs also retain individual move forecasts.
- Transfer-result labels now identify next-gameweek gains accurately; the three-week horizon is an additional safeguard.

## Validation and limits

82 automated tests passed, including browser/server package parity, unavailable or missing-history incoming players, minutes decline, goalkeeper selection, marginal extra free moves, multi-transfer packages, hits and caps. Build and JavaScript syntax checks passed.

A restricted historical check compared underlying forecasts over 14,731 player-gameweek observations from the existing 2025/26 GW21–38 archive. An attempted appearance/clean-sheet adjustment worsened errors and was rejected. The retained forecast changes leave this restricted benchmark effectively unchanged (MAE about 1.033; RMSE about 2.025). This archive does not reconstruct official pre-deadline EP, injuries, fixture revisions or the full live transfer pipeline; it does not establish improved league performance. The new safeguards require prospective validation through the locked decision journal.
