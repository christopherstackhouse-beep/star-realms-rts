# Milestone 02 economy and shared Trade Row

## Safe routes

Eight starting Scouts per player use the resource moon owned by their homeworld. The approach and return berths use the existing planar route finder, speed, acceleration, turning and soft separation. The moon's loading dwell is 4% of the provisional round-trip target, or one second with the current 25-second target. The first returns on the checked-in Frontier were 23.45–26.70 seconds. Travel and congestion determine the actual tick.

Trade starts at zero. A starting Scout carries 0.25 Trade per return, from its catalog Trade value of 1 times the moon yield of 1 and the ship multiplier of 0.25. The simulation stores 10,000 fixed-point increments per Trade and rounds a configured payout once before carrying it. The owner's ledger records each completed return at the authoritative tick. A manual move or formation order cancels the current trade run and discards its cargo. Resume auto trade to start a fresh trip. Purchased ships with a positive catalog Trade value start automatic routes after deployment.

## Prototype deck and purchase ordering

The configurable finite deck lives in [PROTOTYPE_DECK.json](../data/market/PROTOTYPE_DECK.json). It takes the ship designs from the prototype roster and expands their catalog quantities.

| Design | Copies |
| --- | --- |
| Cutter | 3 |
| Blob Fighter | 3 |
| Battle Blob | 1 |
| Trade Bot | 3 |
| Imperial Fighter | 3 |
| Corvette | 2 |

An independent seeded shuffle supplies 15 card instances. Both players see the five offered cards and the number of undrawn cards. The deck order and the other player's ledger, purchase receipts and deployment queue stay private. Replacements retain the bought slot's index. An exhausted slot stays empty.

Purchase commands identify a specific card instance. The simulation validates at submission and again at execution. Commands scheduled for the same tick execute in stable player-ID order, so player A wins a contested offer when both players qualify on the same tick. A successful purchase deducts Trade, removes the instance, reveals its replacement, and reserves contracted capacity in a single simulation step. The losing player's receipt explains the rejection.

Explorer is unlimited and uses its catalog price and deployment time. Command Relay is visible at 8 Trade with its intended +10 capacity shown, but the purchase control stays disabled pending M5 construction. Base and outpost cards are excluded from the prototype deck for the same reason.

## Deployment

A purchase reserves contracted capacity immediately. Active capacity increases only when the ship launches. Deployment uses the catalog delay, rounded up to the next tick. At the due tick, the simulation finds a clear berth near the homeworld and launches the same ship ID shown in the queue. A temporarily blocked berth retries on subsequent ticks. Recovery, Ready Reserve and capacity loss are for M4. Combat, passive base income, and strategic-site capture are outside M2.

The browser preview runs a local match. The Colyseus room uses the same simulation and command protocol for authoritative multiplayer, with private projections and shared offers. Online matchmaking remains outside M2.
