"""Data models for the energy marketplace."""
from pydantic import BaseModel, Field
from typing import Optional, Literal


# --- Node registration ---

class NodeRegister(BaseModel):
    """Request body to register a new grid node."""
    name: str
    zone: str = Field(pattern="^[A-C]$")
    role: Literal["producer", "consumer", "prosumer"]
    base_production_kwh: float = Field(ge=0, default=0)
    base_consumption_kwh: float = Field(ge=0, default=0)


class Node(BaseModel):
    """A registered grid participant."""
    node_id: int                # Maps to Hardhat account index (1-19)
    name: str
    zone: str
    role: str
    base_production_kwh: float
    base_consumption_kwh: float


class NodeEnergyState(BaseModel):
    """Live energy snapshot for a single node."""
    node_id: int
    name: str
    zone: str
    role: str
    current_production: float
    current_consumption: float
    net_energy: float           # positive = surplus, negative = deficit
    status: str                 # "selling" | "buying" | "idle"


# --- Marketplace ---

class Offer(BaseModel):
    """Seller posts energy for sale."""
    seller_id: int
    energy_kwh: float = Field(gt=0)
    min_price_per_kwh: float = Field(gt=0)
    zone: str


class Request(BaseModel):
    """Buyer requests energy to purchase."""
    buyer_id: int
    energy_kwh: float = Field(gt=0)
    max_price_per_kwh: float = Field(gt=0)
    zone: str


class MatchedTrade(BaseModel):
    """Result of the matching engine."""
    buyer_id: int
    seller_id: int
    energy_kwh: float
    price_per_kwh: float
    total_cost: float
    score: float
    zone: str
    settled: bool = False
    tx_hash: Optional[str] = None
