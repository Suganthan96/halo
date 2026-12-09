// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {HaloStock} from "./HaloStock.sol";
import {NavMirrorFeed} from "./NavMirrorFeed.sol";
import {StockMarket} from "./StockMarket.sol";
import {HaloVaultFactory} from "./HaloVaultFactory.sol";
import {IMorpho, MarketParams} from "./interfaces/IMorpho.sol";

/// @title MirrorBatch
/// @notice Pushes many NAV mirror prices in one transaction. The operator (HALO's price relayer) is the
/// only caller; each feed still enforces its own rules (positive answer, never older than the current one).
contract MirrorBatch {
    address public immutable operator;

    error NotOperator();

    constructor(address operator_) {
        operator = operator_;
    }

    /// @return ok how many feeds accepted the new price.
    function pushMany(NavMirrorFeed[] calldata feeds, int256[] calldata answers, uint256[] calldata times)
        external
        returns (uint256 ok)
    {
        if (msg.sender != operator) revert NotOperator();
        for (uint256 i; i < feeds.length; i++) {
            try feeds[i].push(answers[i], times[i]) {
                ok++;
            } catch {}
        }
    }
}

/// @title StockLister
/// @notice Lists many Coinbase tokenized stocks on HALO's testnet in a few transactions: for each one it
/// deploys the testnet token (recording the real Base-mainnet token) and its NAV mirror feed, lists it on
/// the StockMarket, creates the real Morpho Blue USDC market (feed = oracle) and registers it on the factory.
/// The admin hands it ownership of the market and factory for the run and takes it back with `giveBack`.
contract StockLister {
    struct Entry {
        // alphabetical: forge's JSON decoding fills struct fields in key order
        address mainnetToken;
        string name;
        string ticker;
    }

    address public immutable admin;
    StockMarket public immutable market;
    HaloVaultFactory public immutable factory;
    IMorpho public immutable morpho;
    address public immutable usdc;
    address public immutable irm;
    uint256 public immutable lltv;
    address public immutable updater;

    event Added(string ticker, address token, address feed, bytes32 morphoMarketId);

    error NotAdmin();

    modifier onlyAdmin() {
        if (msg.sender != admin) revert NotAdmin();
        _;
    }

    constructor(
        StockMarket market_,
        HaloVaultFactory factory_,
        IMorpho morpho_,
        address usdc_,
        address irm_,
        uint256 lltv_,
        address updater_
    ) {
        admin = msg.sender;
        market = market_;
        factory = factory_;
        morpho = morpho_;
        usdc = usdc_;
        irm = irm_;
        lltv = lltv_;
        updater = updater_;
    }

    function add(Entry[] calldata e) external onlyAdmin returns (address[] memory tokens, address[] memory feeds) {
        tokens = new address[](e.length);
        feeds = new address[](e.length);
        for (uint256 i; i < e.length; i++) {
            NavMirrorFeed feed =
                new NavMirrorFeed(string.concat("Market price ", e[i].ticker, " x Coinbase multiplier (mirror)"), address(0), updater);
            HaloStock st = new HaloStock(
                string.concat(e[i].name, " (HALO testnet)"), string.concat(e[i].ticker, "c"), address(market), e[i].mainnetToken
            );
            market.list(address(st), feed);
            MarketParams memory mp = MarketParams(usdc, address(st), address(feed), irm, lltv);
            morpho.createMarket(mp);
            factory.setLoanMarket(address(st), mp);
            tokens[i] = address(st);
            feeds[i] = address(feed);
            emit Added(e[i].ticker, address(st), address(feed), keccak256(abi.encode(mp)));
        }
    }

    /// @notice Feeds name this contract as admin; lets the admin rotate their updater later.
    function setFeedUpdater(NavMirrorFeed feed, address u) external onlyAdmin {
        feed.setUpdater(u);
    }

    function giveBack() external onlyAdmin {
        Ownable(address(market)).transferOwnership(admin);
        Ownable(address(factory)).transferOwnership(admin);
    }
}
