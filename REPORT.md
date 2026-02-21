# P2P Energy Marketplace — Technical Report

## 1. Overview

A decentralized peer-to-peer energy marketplace where grid nodes (households, solar farms, prosumers) buy and sell energy (kWh) using an ERC20 token on a local Ethereum network. Nodes register as persistent participants, a time-of-day simulation engine drives their energy production/consumption, trades are matched off-chain by a Python engine, and settled on-chain via a Solidity smart contract.

**Architecture:** Node registration, time-based simulation, off-chain matching, on-chain settlement.

```
┌─────────────┐       ┌──────────────────────┐       ┌──────────────────┐
│  React UI   │──────▶│  FastAPI Backend      │──────▶│  Hardhat (Eth)   │
│  :5173      │  REST │  :8000                │ Web3  │  :8545           │
│             │◀──────│                       │◀──────│                  │
│  - Node map │       │  - Node registry      │       │  - EnergyToken   │
│  - Tables   │       │  - Simulation engine  │       │  - EnergyMarket  │
│  - Stats    │       │  - Matching engine     │       │  - 19 accounts   │
│  - Controls │       │  - Settlement          │       │                  │
└─────────────┘       └──────────────────────┘       └──────────────────┘
```

---

## 2. Project Structure

```
transpose_hackathon/
├── blockchain/                    # Ethereum layer
│   ├── contracts/
│   │   └── EnergyMarket.sol       # ERC20 token + settlement contract
│   ├── scripts/
│   │   └── deploy.js              # Deploy contracts, fund 19 accounts
│   ├── hardhat.config.js
│   └── package.json
├── backend/                       # Python API + simulation + matching
│   ├── main.py                    # FastAPI endpoints
│   ├── models.py                  # Pydantic data models
│   ├── simulate.py                # SimulationEngine (node registry + tick loop)
│   ├── matching.py                # Off-chain greedy matching algorithm
│   ├── settlement.py              # Web3.py on-chain settlement
│   ├── deployment.json            # Auto-generated contract addresses
│   └── requirements.txt
├── frontend/                      # React + Vite dashboard
│   ├── src/
│   │   ├── App.jsx                # Main application component
│   │   ├── App.css                # Styling
│   │   ├── main.jsx               # Entry point
│   │   └── index.css
│   ├── package.json
│   └── vite.config.js
└── REPORT.md                      # This file
```

---

## 3. Smart Contracts

### 3.1 EnergyToken (ERC20)

An ERC20 token where 1 token represents 1 unit of energy-currency. Deployed with 1,000,000 initial supply.

| Function | Description |
|----------|-------------|
| `constructor(initialSupply)` | Mints `initialSupply` tokens to deployer |
| `mint(to, amount)` | Owner-only minting for funding test accounts |

### 3.2 EnergyMarket (Settlement)

Handles on-chain trade settlement. The deployer account acts as the `operator`.

| Function | Description |
|----------|-------------|
| `settleTrade(buyer, seller, energyKwh, pricePerKwh)` | Transfers `energyKwh * pricePerKwh` tokens from buyer to seller. Emits `TradeSettled` event. |
| `getTradeCount()` | Returns total settled trades |
| `trades(index)` | Returns trade struct at index |

**Settlement flow:**
1. Buyer has pre-approved the EnergyMarket contract (done during deployment)
2. Backend calls `settleTrade()` as the operator
3. Contract computes `totalCost = energyKwh * pricePerKwh`
4. Contract calls `token.transferFrom(buyer, seller, totalCost)`
5. Trade recorded, `TradeSettled` event emitted

### 3.3 Deployment Script

1. Deploys `EnergyToken` with 1M supply
2. Deploys `EnergyMarket` linked to the token
3. Funds accounts 1-19 with 10,000 ENERGY tokens each
4. Each account approves the market contract for unlimited spending
5. Writes `deployment.json` with addresses and account mappings

---

## 4. Backend (FastAPI + Python)

### 4.1 API Endpoints

#### Node Management

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/nodes/register` | Register a new grid node |
| `DELETE` | `/nodes/{node_id}` | Remove a registered node |
| `GET` | `/nodes` | List all nodes with **live energy state** |
| `GET` | `/nodes/{node_id}` | Get a single node's **live energy state** |

#### Simulation Control

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/simulation/start` | Start auto-tick background loop (5s per tick, 1 tick = 1 simulated hour) |
| `POST` | `/simulation/stop` | Stop the background loop |
| `GET` | `/simulation/status` | Running? Current hour? Tick count? Active offers/requests? |

#### Market Operations

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/offer` | Manually post a sell offer |
| `POST` | `/request` | Manually post a buy request |
| `POST` | `/run_market` | Run matching on current offers/requests + settle on-chain |
| `GET` | `/state` | Full state: nodes, offers, requests, trades, simulation status |

### 4.2 Data Models

**NodeRegister (registration request)**
```
name:                 str    ("Solar Farm A", "House B1", etc.)
zone:                 str    ("A", "B", or "C")
role:                 str    ("producer", "consumer", or "prosumer")
base_production_kwh:  float  (peak solar output capacity)
base_consumption_kwh: float  (peak consumption capacity)
```

**NodeEnergyState (live query response)**
```
node_id:              int     (maps to Hardhat account 1-19)
name:                 str
zone:                 str
role:                 str
current_production:   float   (kWh this tick, varies by time of day)
current_consumption:  float   (kWh this tick, varies by time of day)
net_energy:           float   (production - consumption; + = surplus, - = deficit)
status:               str     ("selling" | "buying" | "idle")
```

**Offer / Request / MatchedTrade** — unchanged from original design (see matching engine section).

### 4.3 Simulation Engine (`simulate.py`)

The `SimulationEngine` class manages the full lifecycle:

#### Node Registry
- Nodes register with `POST /nodes/register` and are assigned sequential account IDs (1-19)
- Each node has a role (producer, consumer, prosumer) and base capacity values
- Max 19 nodes (Hardhat account limit)

#### Time-of-Day Energy Curves

**Solar production curve** — sine wave from 6am to 6pm:
```
solar_factor(hour) = sin(pi * (hour - 6) / 12)    for 6 <= hour <= 18
                   = 0                              otherwise
```
- Zero at night, ramps up at sunrise, peaks at noon (~1.0), back to zero at sunset
- Node production = `base_production_kwh * solar_factor(hour) * noise`

**Consumption curve** — dual Gaussian peaks at 8am and 7pm:
```
demand_factor(hour) = 0.3 + 0.7 * max(morning_peak, evening_peak)
  morning_peak = exp(-(hour - 8)^2 / 8)
  evening_peak = exp(-(hour - 19)^2 / 8)
```
- Base load of 30% always present
- Peaks during morning routines and evening dinner/TV hours
- Dips during midday when people are at work
- Node consumption = `base_consumption_kwh * demand_factor(hour) * noise`

**Noise:** +/-10% random per tick to simulate variability.

#### Auto-Tick Loop

When started via `POST /simulation/start`:
1. Background async task runs every 5 seconds
2. Each tick advances the simulated hour by 1 (cycles 0-23)
3. Clears previous offers/requests
4. For each registered node, computes current energy state:
   - **Surplus nodes** (net > 0.5 kWh) -> auto-generates a sell offer
   - **Deficit nodes** (net < -0.5 kWh) -> auto-generates a buy request (higher deficit = higher bid price)
   - **Idle nodes** (|net| <= 0.5 kWh) -> no order posted
5. Offers use price range $0.08-0.16/kWh, requests use $0.17-0.25/kWh

This means `GET /nodes` returns **different data every 5 seconds** as the simulated day progresses.

### 4.4 Matching Engine (`matching.py`)

Greedy surplus-maximizing matcher:

1. **Filter:** Same zone + price overlap (`buyer.max >= seller.min`)
2. **Score:** `buyer.max_price - seller.min_price` (pure surplus)
3. **Greedy sort:** Highest score first
4. **Partial fills:** Allocate `min(remaining_supply, remaining_demand)` per pair
5. **Clearing price:** Midpoint `(buyer.max + seller.min) / 2`

### 4.5 Settlement (`settlement.py`)

For each matched trade:
1. Look up buyer/seller Ethereum addresses from `deployment.json`
2. Convert price to wei
3. Call `EnergyMarket.settleTrade()` from deployer account
4. Return transaction hash

---

## 5. Frontend (React + Vite)

Single-page app with:

- **Action bar:** Start/Stop Simulation, Run Market, Refresh
- **Stats bar:** Offers, Requests, Trades, On-Chain count, kWh traded, avg price
- **Node registration form:** Name, zone, role, production/consumption capacity
- **Live node states:** Current production, consumption, net energy, status per node
- **Offers/Requests tables:** Zone-coded badges, energy amounts
- **Trades table:** Clearing price, score, settlement status, tx hash

---

## 6. How to Run

### Prerequisites
- Node.js 18+
- Python 3.9+
- npm

### Step-by-step

**Terminal 1 -- Local blockchain:**
```bash
cd blockchain
npm install
npx hardhat node
```

**Terminal 2 -- Deploy contracts:**
```bash
cd blockchain
npx hardhat run scripts/deploy.js --network localhost
```

**Terminal 3 -- FastAPI backend:**
```bash
cd backend
pip install -r requirements.txt
python3 -m uvicorn main:app --host 0.0.0.0 --port 8000
```

**Terminal 4 -- React frontend:**
```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**

### Running the simulation (API)

```bash
# 1. Register nodes
curl -X POST http://localhost:8000/nodes/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Solar Farm A","zone":"A","role":"producer","base_production_kwh":40,"base_consumption_kwh":2}'

curl -X POST http://localhost:8000/nodes/register \
  -H "Content-Type: application/json" \
  -d '{"name":"House B1","zone":"B","role":"consumer","base_production_kwh":0,"base_consumption_kwh":25}'

curl -X POST http://localhost:8000/nodes/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Prosumer C1","zone":"C","role":"prosumer","base_production_kwh":20,"base_consumption_kwh":15}'

# 2. Start simulation (auto-tick every 5s)
curl -X POST http://localhost:8000/simulation/start

# 3. Query live node states (changes every tick)
curl http://localhost:8000/nodes

# 4. Query a single node
curl http://localhost:8000/nodes/1

# 5. Check simulation status
curl http://localhost:8000/simulation/status

# 6. Run market (match + settle on-chain)
curl -X POST http://localhost:8000/run_market

# 7. Get full state
curl http://localhost:8000/state

# 8. Stop simulation
curl -X POST http://localhost:8000/simulation/stop

# 9. Remove a node
curl -X DELETE http://localhost:8000/nodes/3
```

---

## 7. Design Decisions

| Decision | Rationale |
|----------|-----------|
| **Ethereum over Solana** | Hardhat = instant local node, simpler contract model, faster to prototype |
| **Off-chain matching** | Matching logic is complex (partial fills, scoring). On-chain only for settlement. |
| **Node registration** | Persistent identities allow tracking energy state over time, building maps, querying individual nodes |
| **Time-of-day simulation** | Realistic solar/demand curves make the demo compelling -- solar farms produce at noon, consumers spike morning/evening |
| **Auto-tick loop** | 5s interval advances 1 simulated hour, completing a full day cycle in 2 minutes. Fast enough for live demo. |
| **Greedy matching** | Good-enough surplus maximization without LP complexity |
| **Midpoint clearing** | Fair 50/50 split of surplus between buyer and seller |
| **In-memory state** | No database needed for demo |

---

## 8. Simulation Behavior Over a Day

| Hour | Solar Factor | Demand Factor | Typical State |
|------|-------------|---------------|---------------|
| 0-5  | 0.00        | 0.30          | All buying (night, base load only) |
| 6    | 0.00        | 0.35          | Dawn, consumers waking up |
| 8    | 0.50        | 1.00          | Morning peak demand, solar ramping |
| 10   | 0.87        | 0.55          | Solar strong, demand dropping |
| 12   | 1.00        | 0.35          | Peak solar, low demand -- max surplus |
| 14   | 0.87        | 0.40          | Solar still strong |
| 17   | 0.26        | 0.75          | Solar fading, evening demand rising |
| 19   | 0.00        | 1.00          | Peak evening demand, no solar -- max deficit |
| 22   | 0.00        | 0.40          | Night, demand tapering |

Prosumers flip from "selling" (midday surplus) to "buying" (evening deficit) -- visible in real-time via `GET /nodes`.

---

## 9. Limitations (MVP scope)

- **No persistence** -- restarting loses all registered nodes and trades
- **No authentication** -- any client can register nodes or post orders
- **No gas optimization** -- contracts not optimized
- **No oracle** -- prices are simulated, not from real markets
- **19 node limit** -- constrained by Hardhat's default 20 signers
- **No WebSocket** -- frontend polls, no push updates
- **Integer kWh on-chain** -- fractional kWh truncated during settlement
- **Single operator** -- all on-chain calls from deployer account

---

## 10. Verified Test Results

From a live test run:

**Node Registration:**
- 6 nodes registered: 2 producers, 3 consumers, 1 prosumer across zones A/B/C

**Simulation:**
- Auto-tick confirmed working (5s interval)
- Hour advanced from 6 -> 13 over 7 ticks
- Solar Farm A: 0 kWh at hour 6 -> 39.83 kWh at hour 12 (peak solar)
- House B1: 25.15 kWh consumption at hour 8 (morning peak) -> 10.40 kWh at hour 12 (midday dip)
- Prosumer C1: deficit at hour 8 (buying) -> surplus at hour 12 (selling) -- role flip confirmed

**Market Execution:**
- 3 trades matched at hour 12
- 3/3 settled on-chain with valid tx hashes
- Clearing prices: $0.1494-0.1565/kWh
- Token transfers via `transferFrom` confirmed
