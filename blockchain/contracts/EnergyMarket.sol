// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title ENERGY Token - ERC20 token representing energy credits (1 token = 1 kWh-dollar)
contract EnergyToken is ERC20 {
    address public owner;

    constructor(uint256 initialSupply) ERC20("Energy Token", "ENERGY") {
        owner = msg.sender;
        _mint(msg.sender, initialSupply * 10 ** decimals());
    }

    /// @notice Mint tokens to simulate funding households
    function mint(address to, uint256 amount) external {
        require(msg.sender == owner, "Only owner can mint");
        _mint(to, amount);
    }
}

/// @title EnergyMarket - Settles matched energy trades on-chain
contract EnergyMarket {
    EnergyToken public token;
    address public operator; // The backend that calls settleTrade

    struct Trade {
        address buyer;
        address seller;
        uint256 energyKwh;    // in whole kWh
        uint256 pricePerKwh;  // in token wei per kWh
        uint256 totalCost;
        uint256 timestamp;
    }

    Trade[] public trades;

    event TradeSettled(
        uint256 indexed tradeId,
        address indexed buyer,
        address indexed seller,
        uint256 energyKwh,
        uint256 pricePerKwh,
        uint256 totalCost
    );

    constructor(address _token) {
        token = EnergyToken(_token);
        operator = msg.sender;
    }

    /// @notice Settle a matched trade. Buyer must have approved this contract.
    /// @dev Called by the off-chain matching engine via the backend.
    function settleTrade(
        address buyer,
        address seller,
        uint256 energyKwh,
        uint256 pricePerKwh
    ) external {
        require(msg.sender == operator, "Only operator");
        uint256 totalCost = energyKwh * pricePerKwh;

        // Transfer tokens from buyer to seller
        bool success = token.transferFrom(buyer, seller, totalCost);
        require(success, "Token transfer failed");

        uint256 tradeId = trades.length;
        trades.push(Trade({
            buyer: buyer,
            seller: seller,
            energyKwh: energyKwh,
            pricePerKwh: pricePerKwh,
            totalCost: totalCost,
            timestamp: block.timestamp
        }));

        emit TradeSettled(tradeId, buyer, seller, energyKwh, pricePerKwh, totalCost);
    }

    /// @notice Get total number of settled trades
    function getTradeCount() external view returns (uint256) {
        return trades.length;
    }
}
