# NashEnergy — Mathematical Foundations

## 1. Energy Simulation Model

### 1.1 Solar Production Curve

Each producer node has a base production capacity $P_{\text{base}}$ (kWh). Actual production at hour $h$ is scaled by a solar factor — a sine wave over daylight hours (6am–6pm):

$$
\sigma(h) = \begin{cases}
\sin\!\left(\frac{\pi\,(h - 6)}{12}\right) & 6 \le h \le 18 \\
0 & \text{otherwise}
\end{cases}
$$

| Hour | $\sigma(h)$ | Meaning |
|------|-------------|---------|
| 0–5  | 0.00        | Night — zero production |
| 6    | 0.00        | Dawn — ramp begins |
| 9    | 0.71        | Morning — strong output |
| 12   | 1.00        | Noon — peak solar |
| 15   | 0.71        | Afternoon — declining |
| 18   | 0.00        | Sunset — zero |

Actual production for node $i$ at hour $h$:

$$
P_i(h) = P_{\text{base},i} \cdot \sigma(h) \cdot \xi_i
$$

where $\xi_i \sim \mathcal{U}(0.9, 1.1)$ is a ±10% noise term sampled per tick to simulate real-world variability (cloud cover, inverter fluctuation, etc.).

---

### 1.2 Consumption Curve

Each consumer node has a base consumption capacity $C_{\text{base}}$ (kWh). Demand follows a dual-Gaussian model with peaks at 8am (morning routine) and 7pm (evening dinner/TV):

$$
\delta(h) = \min\!\left(1.0,\; 0.3 + 0.7 \cdot \max\!\left(e^{-(h-8)^2 / 8},\; e^{-(h-19)^2 / 8}\right)\right)
$$

| Component | Formula | Role |
|-----------|---------|------|
| Base load | $0.3$ | Always-on load (refrigerator, standby, etc.) |
| Morning peak | $e^{-(h-8)^2 / 8}$ | Gaussian centered at 8am, $\sigma^2 = 4$ |
| Evening peak | $e^{-(h-19)^2 / 8}$ | Gaussian centered at 7pm, $\sigma^2 = 4$ |

Actual consumption for node $i$ at hour $h$:

$$
C_i(h) = C_{\text{base},i} \cdot \delta(h) \cdot \xi_i
$$

---

### 1.3 Net Energy & Status

Net energy determines whether a node is a buyer, seller, or idle:

$$
N_i(h) = P_i(h) - C_i(h)
$$

$$
\text{status}_i = \begin{cases}
\texttt{selling} & N_i > 0.5 \text{ kWh} \\
\texttt{buying} & N_i < -0.5 \text{ kWh} \\
\texttt{idle} & |N_i| \le 0.5 \text{ kWh}
\end{cases}
$$

The ±0.5 kWh dead zone prevents trivial orders (noise-only trades).

---

## 2. Order Generation

Orders are auto-generated each tick based on node status.

### 2.1 Sell Offers (Surplus Nodes)

For nodes with $N_i > 0.5$:

$$
\text{Offer}_i = \left(\text{seller\_id} = i,\; q_i = |N_i|,\; p_{\min,i} = 0.08 + U(0, 0.08)\right)
$$

Offer price $p_{\min} \in [\$0.08, \$0.16]$/kWh — randomized floor price.

### 2.2 Buy Requests (Deficit Nodes)

For nodes with $N_i < -0.5$:

$$
r_i = \min\!\left(1.0,\; \frac{|N_i|}{C_{\text{base},i}}\right)
$$

$$
\text{Request}_i = \left(\text{buyer\_id} = i,\; q_i = |N_i|,\; p_{\max,i} = 0.25 - U(0, 0.08) \cdot (1 - r_i)\right)
$$

The deficit ratio $r_i$ introduces **urgency pricing**: nodes with higher deficits (relative to their capacity) bid closer to the $0.25 ceiling. This is a form of truthful value revelation — agents with greater need express higher willingness-to-pay.

| Deficit Ratio $r_i$ | Max Price Range | Interpretation |
|---------------------|-----------------|----------------|
| $\approx 0$ (small deficit) | $\$0.17 – \$0.25$ | Low urgency, wide price range |
| $\approx 1$ (full capacity deficit) | $\approx \$0.25$ | Maximum urgency, bids at ceiling |

---

## 3. Matching Algorithm

The matching engine is a **greedy surplus-maximizing double auction** operating within zone constraints.

### 3.1 Candidate Pair Construction

For each buyer $j$ and seller $i$, a valid candidate pair requires:

1. **Same zone**: $\text{zone}_i = \text{zone}_j$
2. **Price overlap**: $p_{\max,j} \ge p_{\min,i}$

If both conditions hold, the pair's **surplus score** is:

$$
s_{i,j} = p_{\max,j} - p_{\min,i}
$$

This represents the total gains from trade — the "room" between what the buyer will pay and what the seller will accept.

### 3.2 Greedy Allocation

All valid candidate pairs are sorted by descending surplus score:

$$
\text{sorted candidates} = \text{sort}\bigl(\{(s_{i,j}, j, i)\}\bigr) \text{ by } s \downarrow
$$

Iterate through sorted candidates. For each pair $(j, i)$:

$$
q^* = \min\!\left(q_i^{\text{remaining}},\; q_j^{\text{remaining}}\right)
$$

If $q^* > 0$, execute a trade of $q^*$ kWh and update remaining capacities:

$$
q_i^{\text{remaining}} \leftarrow q_i^{\text{remaining}} - q^*
$$
$$
q_j^{\text{remaining}} \leftarrow q_j^{\text{remaining}} - q^*
$$

This allows **partial fills**: a large seller can supply multiple small buyers, and vice versa.

### 3.3 Clearing Price

For each matched trade, the clearing price is the **midpoint** of the buyer's max and seller's min:

$$
p^* = \frac{p_{\max,j} + p_{\min,i}}{2}
$$

**Properties of midpoint clearing:**

| Property | Holds? | Explanation |
|----------|--------|-------------|
| Individual rationality | ✅ | $p_{\min,i} \le p^* \le p_{\max,j}$ — both sides trade at a price weakly better than their reservation |
| Budget balance | ✅ | All payments flow buyer → seller, no subsidies |
| Surplus splitting | ✅ | Each side captures exactly half the surplus: $\frac{s_{i,j}}{2}$ |
| Incentive compatibility | ≈ | Truthful bidding is approximately optimal under this mechanism |

### 3.4 Trade Output

Each matched trade produces:

$$
\text{Trade} = \left(j, i, q^*, p^*, \text{total} = q^* \cdot p^*, s_{i,j}, \text{zone}\right)
$$

### 3.5 Complexity

With $n$ offers and $m$ requests:

- Candidate generation: $O(n \cdot m)$
- Sorting: $O(n \cdot m \cdot \log(n \cdot m))$
- Allocation: $O(n \cdot m)$

**Total: $O(n \cdot m \cdot \log(n \cdot m))$**

---

## 4. On-Chain Settlement

Each matched trade is settled on-chain via the `EnergyMarket` smart contract.

### 4.1 Token Transfer

The contract computes total cost in token wei:

$$
\text{totalCost} = \text{energyKwh} \times \text{pricePerKwh}
$$

where `energyKwh` is truncated to an integer (fractional kWh lost) and `pricePerKwh` is converted to wei ($\times 10^{18}$).

The contract calls `token.transferFrom(buyer, seller, totalCost)`, which atomically moves ERC20 tokens. This requires the buyer to have pre-approved the market contract (done during deployment).

### 4.2 Settlement Guarantees

| Guarantee | Mechanism |
|-----------|-----------|
| Atomicity | Solidity transaction — all-or-nothing |
| Immutability | Trade struct stored on-chain in `trades[]` array |
| Auditability | `TradeSettled` event emitted with indexed buyer/seller |
| Non-repudiation | Transaction hash serves as cryptographic proof |

---

## 5. Game-Theoretic Analysis

### 5.1 Nash Equilibrium

Under the midpoint clearing mechanism, truthful bidding constitutes an approximate Nash equilibrium:

- **Seller deviation**: If seller $i$ raises $p_{\min,i}$, fewer buyers satisfy the price overlap constraint, reducing match probability. The clearing price increases by only half the deviation ($\Delta p / 2$), making the gamble unprofitable in expectation.

- **Buyer deviation**: If buyer $j$ lowers $p_{\max,j}$, the same logic applies symmetrically.

- **Stability**: No agent can unilaterally improve expected payoff by deviating from truthful reporting.

### 5.2 Myerson-Satterthwaite Trade-off

By the Myerson-Satterthwaite impossibility theorem, no mechanism can simultaneously achieve all four:

1. Full allocative efficiency
2. Incentive compatibility
3. Individual rationality
4. Budget balance

NashEnergy sacrifices a small degree of **efficiency** (greedy matching ≠ globally optimal matching) in exchange for the other three properties. The greedy approximation achieves near-optimal welfare in practice because high-surplus pairs (the "easy wins") are matched first.

---

## 6. Simulation Timing

| Parameter | Value |
|-----------|-------|
| Tick interval | 5 seconds real-time |
| Simulated time per tick | 1 hour |
| Full day cycle | 120 seconds (2 minutes) |
| Simulation start hour | 6am (sunrise) |
| Hour wrap | $h \leftarrow (h + 1) \bmod 24$ |

---

## 7. Constants Reference

| Constant | Value | Source |
|----------|-------|--------|
| `BASE_SELL_PRICE` | $0.08/kWh | `simulate.py` |
| `BASE_BUY_PRICE` | $0.25/kWh | `simulate.py` |
| Sell price range | $[0.08, 0.16]$ | `BASE_SELL + U(0, 0.08)` |
| Buy price range | $\approx [0.17, 0.25]$ | `BASE_BUY - U(0, 0.08)·(1-r)` |
| Noise factor | $\pm 10\%$ | $\xi \sim U(0.9, 1.1)$ |
| Dead zone | $\pm 0.5$ kWh | Threshold for idle status |
| Initial token supply | 1,000,000 ENERGY | Deployment script |
| Tokens per test account | 10,000 ENERGY | 19 accounts funded |
| Max nodes | 19 | Hardhat signer limit |
