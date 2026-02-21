"""
Off-chain matching engine for the energy marketplace.

Algorithm:
1. Filter buyer-seller pairs in the same zone with price overlap
2. Score each pair: score = (buyer.max_price - seller.min_price) (pure surplus)
3. Sort by score descending (greedy allocation)
4. Allocate energy with partial fills until supply or demand exhausted
"""
from models import Offer, Request, MatchedTrade


def run_matching(offers: list[Offer], requests: list[Request]) -> list[MatchedTrade]:
    """Match buyers and sellers. Returns list of trades to settle."""

    # Track remaining capacity for partial fills
    remaining_supply = {i: o.energy_kwh for i, o in enumerate(offers)}
    remaining_demand = {j: r.energy_kwh for j, r in enumerate(requests)}

    # Build all valid (buyer, seller) pairs with price overlap in same zone
    candidates = []
    for j, req in enumerate(requests):
        for i, off in enumerate(offers):
            if off.zone != req.zone:
                continue
            if req.max_price_per_kwh < off.min_price_per_kwh:
                continue  # No price overlap
            score = req.max_price_per_kwh - off.min_price_per_kwh
            candidates.append((score, j, i))

    # Greedy: highest score first
    candidates.sort(key=lambda x: x[0], reverse=True)

    trades = []
    for score, j, i in candidates:
        supply_left = remaining_supply.get(i, 0)
        demand_left = remaining_demand.get(j, 0)
        if supply_left <= 0 or demand_left <= 0:
            continue

        # Partial fill: trade the minimum of what's available
        trade_kwh = min(supply_left, demand_left)

        # Clearing price = midpoint between buyer max and seller min
        clearing_price = (requests[j].max_price_per_kwh + offers[i].min_price_per_kwh) / 2

        trades.append(MatchedTrade(
            buyer_id=requests[j].buyer_id,
            seller_id=offers[i].seller_id,
            energy_kwh=round(trade_kwh, 2),
            price_per_kwh=round(clearing_price, 4),
            total_cost=round(trade_kwh * clearing_price, 4),
            score=round(score, 4),
            zone=offers[i].zone,
        ))

        remaining_supply[i] -= trade_kwh
        remaining_demand[j] -= trade_kwh

    return trades
