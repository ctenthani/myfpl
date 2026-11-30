# MyFPL bench and lineup audit — 30 November 2026

## Confirmed outcomes

Official team 5195954 is Chifundo myFPL 11; 1932256 is XifundoFC. Zampira (226244) currently lists them 20th of 21 and 6th respectively. GW12 is not finished or checked; its live scores, history and league updates are not yet synchronised and must not be treated as final.

Completed weeks for team 5195954:

| GW | Official points | Official bench points | Best legal XI gain with the same captain, hindsight |
|---|---:|---:|---:|
| 8 | 22 | 10 | 7 |
| 9 | 47 | 12 | 8 |
| 10 | 71 | 14 | 6 |
| 11 | 29 | 16 | 13 |
| Total | 169 | 52 | 34 |

Examples: Trafford scored 10 on the GW8 bench; Havertz 9 in GW9; Tzolakis and Ajayi scored 10 and 6 on the GW11 bench. Raw bench points are not all recoverable: only one goalkeeper can play, and formation, displaced starters, captaincy and automatic substitutions constrain the gain. The hindsight comparison exhaustively enumerates legal elevens from each actual 15, holds the official captain and captain bonus fixed, and compares the player points under the official multipliers. It does not change transfers or chips. None of these weeks used Bench Boost.

For comparison, 1932256 left 14 points on its bench in those four completed weeks; its best legal same-captain hindsight gain was 11. These are official submitted teams, not proof that the app selected or caused those exact lineups. The signed-out browser did not expose the private pre-deadline recommendation journal, so attribution remains unverified. Hindsight totals cannot be promised as forecast gains.

## Defects observed and corrections

The open app showed GW8 with an October deadline on 30 November, although a fresh official bootstrap showed current GW12 and next GW13. The Team ID field showed 1932256 while its loaded squad/status was 5195954. A tab retained in memory had no freshness checks or resume refresh; changing teams could launch overlapping initialisations.

- Refresh stale official data on resume and periodically when not editing. Require current data and matching loaded Team ID before optimisation and Weekly Plan generation.
- Serialise/coalesce initialisation; reject late team loads before publishing status. Apply an incoming URL Team ID only once so it cannot undo subsequent manual switches.
- Fetch recent squad playing-minute histories before optimisation. Include completed fixtures even while the rest of their gameweek is unfinished; exclude future/unplayed fixtures. Explicitly report unavailable coverage.
- Use the same legal, captain-aware best-XI selector for Squad and the server planner. Remove the weaker partial-squad fallback.
- Keep optimised/manual drafts scoped to the team and gameweek so automatic refresh does not silently replace them with prior official lineups. Do not recalculate bank for a lineup-only change.
- Make Apply lineup work even when transfer advice is Hold. Previously this action returned without improving the XI. A compact projected-upgrade warning highlights useful bench changes without suggesting unnecessary transfers.
- Require official fixture loading to succeed; do not quietly forecast against an empty fixture list.

The forecast formula was not tuned to these observed bench hauls. Recent outcomes do not justify claiming that a new forecast wins mini-leagues. Transfers, chips and official team submissions remain manager-controlled.

## Evidence and validation

Snapshots and the exhaustive hindsight calculation output are stored in the workspace at `artifacts/myfpl-audit-20261130`. Automated regressions cover stale/mismatched-team blocking, serial refreshes, recent completed-fixture minutes and shared legal lineup selection, alongside existing captaincy, hits, cloud/account isolation, selling-price and payment tests.

Official sources: [team history](https://fantasy.premierleague.com/api/entry/5195954/history/), [GW11 picks](https://fantasy.premierleague.com/api/entry/5195954/event/11/picks/), [GW11 player results](https://fantasy.premierleague.com/api/event/11/live/), [Zampira standings](https://fantasy.premierleague.com/api/leagues-classic/226244/standings/), [gameweek status](https://fantasy.premierleague.com/api/bootstrap-static/).

Release validation: 68 automated checks passed and the public build completed. Live verification loaded GW13 for 5195954, optimised from fresh official squad history and retained the local draft on reload. No official transfers, chips or lineup submissions were made.
