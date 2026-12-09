// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title HaloStock
/// @notice Testnet stand-in for a Coinbase tokenized stock (B20-style, 8 decimals, e.g. NVDAc).
/// The real tokens live only on Base mainnet; on Base Sepolia the StockMarket mints and burns these
/// at the real mainnet NAV price mirrored by NavMirrorFeed.
contract HaloStock is ERC20 {
    address public immutable market;
    /// @notice Address of the real token on Base mainnet that this one stands in for.
    address public immutable mainnetToken;

    error NotMarket();

    constructor(string memory name_, string memory symbol_, address market_, address mainnetToken_)
        ERC20(name_, symbol_)
    {
        market = market_;
        mainnetToken = mainnetToken_;
    }

    function decimals() public pure override returns (uint8) {
        return 8;
    }

    function mint(address to, uint256 amount) external {
        if (msg.sender != market) revert NotMarket();
        _mint(to, amount);
    }

    function burn(address from, uint256 amount) external {
        if (msg.sender != market) revert NotMarket();
        _burn(from, amount);
    }
}
