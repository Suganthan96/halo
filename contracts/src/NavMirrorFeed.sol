// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IPriceFeed} from "./interfaces/IPriceFeed.sol";
import {IMorphoOracle} from "./interfaces/IMorpho.sol";

/// @title NavMirrorFeed
/// @notice Copies a Base-mainnet Coinbase NAV feed onto Base Sepolia. A relayer pushes the real
/// answer together with the real mainnet `updatedAt`, so staleness checks behave exactly as on mainnet.
/// It is also the Morpho Blue oracle for the stock/USDC market (8-decimal stock, 6-decimal USDC).
contract NavMirrorFeed is IPriceFeed, IMorphoOracle {
    uint8 public constant decimals = 8;
    string public description;
    /// @notice The mainnet feed being mirrored.
    address public immutable source;
    address public updater;
    address public immutable admin;

    uint80 public roundId;
    int256 public answer;
    uint256 public updatedAt;

    event Mirrored(uint80 indexed roundId, int256 answer, uint256 updatedAt);
    event UpdaterChanged(address updater);

    error NotUpdater();
    error BadAnswer();
    error OlderThanCurrent();

    constructor(string memory description_, address source_, address updater_) {
        description = description_;
        source = source_;
        updater = updater_;
        admin = msg.sender;
    }

    function setUpdater(address u) external {
        if (msg.sender != admin) revert NotUpdater();
        updater = u;
        emit UpdaterChanged(u);
    }

    function push(int256 answer_, uint256 updatedAt_) external {
        if (msg.sender != updater) revert NotUpdater();
        if (answer_ <= 0) revert BadAnswer();
        if (updatedAt_ < updatedAt || updatedAt_ > block.timestamp + 5 minutes) revert OlderThanCurrent();
        roundId += 1;
        answer = answer_;
        updatedAt = updatedAt_;
        emit Mirrored(roundId, answer_, updatedAt_);
    }

    /// @notice Morpho price: USDC units (6 dec) per stock unit (8 dec), scaled by 1e36.
    /// answer(1e8 USD) * 1e6 / 1e8 / 1e8 * 1e36 = answer * 1e26
    function price() external view returns (uint256) {
        return uint256(answer) * 1e26;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (roundId, answer, updatedAt, updatedAt, roundId);
    }
}
