"""
FastAPI backend for the P2P Energy Marketplace.

Endpoints:
  POST   /nodes/register      - Register a grid node
  DELETE /nodes/{node_id}      - Remove a node
  GET    /nodes                - List all nodes with live energy state
  GET    /nodes/{node_id}      - Get single node's live energy state
  POST   /simulation/start    - Start auto-tick background loop
  POST   /simulation/stop     - Stop background loop
  GET    /simulation/status   - Current simulation state
  POST   /offer               - Manually add a sell offer
  POST   /request             - Manually add a buy request
  POST   /run_market          - Run matching + on-chain settlement
  GET    /state               - Full marketplace state
"""
import asyncio
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from models import NodeRegister, Offer, Request
from matching import run_matching
from settlement import settle_trade_onchain
from simulate import SimulationEngine

app = FastAPI(title="P2P Energy Marketplace")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

# Single simulation engine instance
sim = SimulationEngine()
_main_loop: asyncio.AbstractEventLoop = None


@app.on_event("startup")
async def on_startup():
    global _main_loop
    _main_loop = asyncio.get_running_loop()


# --- Node registration ---

@app.post("/nodes/register")
def register_node(data: NodeRegister):
    """Register a new grid participant."""
    try:
        node = sim.register_node(data)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"status": "ok", "node": node.model_dump()}


@app.delete("/nodes/{node_id}")
def remove_node(node_id: int):
    """Remove a registered node."""
    if not sim.remove_node(node_id):
        raise HTTPException(404, f"Node {node_id} not found")
    return {"status": "ok", "removed": node_id}


@app.get("/nodes")
def list_nodes():
    """List all registered nodes with their current live energy state."""
    states = sim.get_all_states()
    return {
        "hour": sim.hour,
        "nodes": [s.model_dump() for s in states],
    }


@app.get("/nodes/{node_id}")
def get_node(node_id: int):
    """Get a single node's live energy state."""
    node = sim.nodes.get(node_id)
    if not node:
        raise HTTPException(404, f"Node {node_id} not found")
    state = sim.get_node_state(node)
    return {"hour": sim.hour, "node": state.model_dump()}


# --- Simulation control ---

@app.post("/simulation/start")
def start_simulation():
    """Start the auto-tick simulation loop."""
    sim.start(_main_loop)
    return {"status": "ok", "message": "Simulation started", **sim.status()}


@app.post("/simulation/stop")
def stop_simulation():
    """Stop the simulation loop."""
    sim.stop()
    return {"status": "ok", "message": "Simulation stopped", **sim.status()}


@app.get("/simulation/status")
def simulation_status():
    """Get current simulation status."""
    return sim.status()


# --- Manual order entry ---

@app.post("/offer")
def post_offer(offer: Offer):
    """Manually post a sell offer."""
    sim.offers.append(offer)
    return {"status": "ok", "total_offers": len(sim.offers)}


@app.post("/request")
def post_request(request: Request):
    """Manually post a buy request."""
    sim.requests.append(request)
    return {"status": "ok", "total_requests": len(sim.requests)}


# --- Market execution ---

@app.post("/run_market")
def run_market():
    """Run matching engine on current offers/requests, then settle on-chain."""
    if not sim.offers or not sim.requests:
        raise HTTPException(400, "Need at least one offer and one request")

    matched = run_matching(sim.offers, sim.requests)

    settled = []
    for trade in matched:
        try:
            tx_hash = settle_trade_onchain(
                trade.buyer_id, trade.seller_id,
                trade.energy_kwh, trade.price_per_kwh,
            )
            trade.settled = True
            trade.tx_hash = tx_hash
        except Exception as e:
            trade.settled = False
            trade.tx_hash = str(e)
        settled.append(trade)

    sim.trades.clear()
    sim.trades.extend(settled)

    return {
        "status": "ok",
        "hour": sim.hour,
        "matched": len(settled),
        "settled": sum(1 for t in settled if t.settled),
        "trades": [t.model_dump() for t in settled],
    }


# --- Full state ---

@app.get("/state")
def get_state():
    """Return full marketplace state: nodes, offers, requests, trades."""
    return {
        "hour": sim.hour,
        "simulation_running": sim.running,
        "nodes": [s.model_dump() for s in sim.get_all_states()],
        "offers": [o.model_dump() for o in sim.offers],
        "requests": [r.model_dump() for r in sim.requests],
        "trades": [t.model_dump() for t in sim.trades],
    }
