"""
On-chain settlement via Web3.py.

Reads deployment.json for contract addresses, then calls
EnergyMarket.settleTrade() for each matched trade.
"""
import json
from pathlib import Path
from web3 import Web3

# Connect to local Hardhat node
w3 = Web3(Web3.HTTPProvider("http://127.0.0.1:8545"))

# Load deployment info
DEPLOY_PATH = Path(__file__).parent / "deployment.json"

# ABI fragments we need (only the functions we call)
MARKET_ABI = json.loads("""[
    {
        "inputs": [
            {"name": "buyer", "type": "address"},
            {"name": "seller", "type": "address"},
            {"name": "energyKwh", "type": "uint256"},
            {"name": "pricePerKwh", "type": "uint256"}
        ],
        "name": "settleTrade",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function"
    },
    {
        "inputs": [],
        "name": "getTradeCount",
        "outputs": [{"name": "", "type": "uint256"}],
        "stateMutability": "view",
        "type": "function"
    }
]""")


def load_deployment():
    """Load contract addresses and accounts from deployment.json."""
    with open(DEPLOY_PATH) as f:
        return json.load(f)


def get_account_address(deployment: dict, account_id: int) -> str:
    """Map account index to Ethereum address."""
    for acc in deployment["accounts"]:
        if acc["index"] == account_id:
            return acc["address"]
    raise ValueError(f"Account {account_id} not found")


def settle_trade_onchain(buyer_id: int, seller_id: int, energy_kwh: float, price_per_kwh: float) -> str:
    """
    Call EnergyMarket.settleTrade() on the local Hardhat node.

    We use integer amounts: energy in whole kWh, price in token wei (1e18).
    For simplicity, 1 token = 1 unit of price.
    """
    deployment = load_deployment()
    market_addr = deployment["market_address"]
    deployer_addr = deployment["deployer"]

    market = w3.eth.contract(address=market_addr, abi=MARKET_ABI)

    buyer_addr = get_account_address(deployment, buyer_id)
    seller_addr = get_account_address(deployment, seller_id)

    # Convert to integer wei amounts
    energy_int = int(energy_kwh)
    price_int = Web3.to_wei(price_per_kwh, "ether")  # price per kWh in token wei

    tx_hash = market.functions.settleTrade(
        buyer_addr, seller_addr, energy_int, price_int
    ).transact({"from": deployer_addr})

    receipt = w3.eth.wait_for_transaction_receipt(tx_hash)
    return receipt["transactionHash"].hex()
