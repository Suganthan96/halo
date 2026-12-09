// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IPriceFeed} from "./interfaces/IPriceFeed.sol";
import {HaloStock} from "./HaloStock.sol";

/// @title StockMarket
/// @notice Testnet market: buys and sells HaloStock tokens against real USDC (Circle, Base Sepolia) at the NAV price ± 0.30%.
/// Prices older than MAX_PRICE_AGE, or zero, are refused (same guards HALO uses on mainnet feeds).
contract StockMarket is Ownable {
    using SafeERC20 for IERC20;

    uint256 public constant SPREAD_BPS = 30;
    uint256 public constant MAX_PRICE_AGE = 26 hours;

    IERC20 public immutable usdc; // 6 decimals

    struct Listing {
        IPriceFeed feed; // 8 decimals, USD per whole token
        bool listed;
    }

    mapping(address stock => Listing) public listings;
    address[] public stockList;

    event Listed(address indexed stock, address feed);
    event Bought(address indexed buyer, address indexed stock, uint256 usdcIn, uint256 stockOut, uint256 price);
    event Sold(address indexed seller, address indexed stock, uint256 stockIn, uint256 usdcOut, uint256 price);

    error NotListed(address stock);
    error StalePrice(address stock, uint256 updatedAt);
    error BadPrice(address stock);
    error Slippage(uint256 out, uint256 minOut);
    error ZeroAmount();

    constructor(IERC20 usdc_, address owner_) Ownable(owner_) {
        usdc = usdc_;
    }

    function list(address stock, IPriceFeed feed) external onlyOwner {
        if (!listings[stock].listed) stockList.push(stock);
        listings[stock] = Listing(feed, true);
        emit Listed(stock, address(feed));
    }

    function stocks() external view returns (address[] memory) {
        return stockList;
    }

    /// @notice NAV price (8 decimals) after the age and zero checks.
    function price(address stock) public view returns (uint256 p, uint256 updatedAt) {
        Listing memory l = listings[stock];
        if (!l.listed) revert NotListed(stock);
        int256 answer;
        (, answer,, updatedAt,) = l.feed.latestRoundData();
        if (answer <= 0) revert BadPrice(stock);
        if (block.timestamp > updatedAt + MAX_PRICE_AGE) revert StalePrice(stock, updatedAt);
        p = uint256(answer);
    }

    /// @notice USD value (6 decimals) of `amount` stock units (8 decimals) at NAV.
    function valueOf(address stock, uint256 amount) public view returns (uint256) {
        (uint256 p,) = price(stock);
        // amount(1e8) * price(1e8) / 1e10 → 1e6
        return amount * p / 1e10;
    }

    function quoteBuy(address stock, uint256 usdcIn) public view returns (uint256 stockOut, uint256 p) {
        (p,) = price(stock);
        uint256 ask = p * (10_000 + SPREAD_BPS) / 10_000;
        // usdc(1e6) * 1e10 / ask(1e8) → 1e8 stock units
        stockOut = usdcIn * 1e10 / ask;
    }

    function quoteSell(address stock, uint256 stockIn) public view returns (uint256 usdcOut, uint256 p) {
        (p,) = price(stock);
        uint256 bid = p * (10_000 - SPREAD_BPS) / 10_000;
        usdcOut = stockIn * bid / 1e10;
    }

    function buy(address stock, uint256 usdcIn, uint256 minOut, address to) external returns (uint256 out) {
        if (usdcIn == 0) revert ZeroAmount();
        uint256 p;
        (out, p) = quoteBuy(stock, usdcIn);
        if (out < minOut || out == 0) revert Slippage(out, minOut);
        usdc.safeTransferFrom(msg.sender, address(this), usdcIn);
        HaloStock(stock).mint(to, out);
        emit Bought(to, stock, usdcIn, out, p);
    }

    function sell(address stock, uint256 stockIn, uint256 minOut, address to) external returns (uint256 out) {
        if (stockIn == 0) revert ZeroAmount();
        uint256 p;
        (out, p) = quoteSell(stock, stockIn);
        if (out < minOut) revert Slippage(out, minOut);
        HaloStock(stock).burn(msg.sender, stockIn);
        usdc.safeTransfer(to, out);
        emit Sold(msg.sender, stock, stockIn, out, p);
    }
}
