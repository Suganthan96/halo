// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IMorpho, MarketParams} from "../src/interfaces/IMorpho.sol";
import {HaloVaultFactory} from "../src/HaloVaultFactory.sol";

/// Real Morpho Blue loan markets (borrow USDC against the stock, liquidation at 77% LTV) for the
/// listed stocks that don't have one yet. Each stock's NAV mirror feed is its Morpho oracle, as in
/// Deploy.s.sol. Seeds each market with SEED_USDC (default $1) from the deployer.
///   TICKERS=AMZN,ANT,... forge script script/AddLoanMarkets.s.sol --rpc-url $BASE_SEPOLIA_RPC --broadcast
contract AddLoanMarkets is Script {
    function run() external {
        string memory dep = vm.readFile("deployments/base-sepolia.json");
        address usdc = vm.parseJsonAddress(dep, ".usdc");
        IMorpho morpho = IMorpho(vm.parseJsonAddress(dep, ".morpho"));
        address irm = vm.parseJsonAddress(dep, ".irm");
        uint256 lltv = vm.parseJsonUint(dep, ".lltv");
        HaloVaultFactory factory = HaloVaultFactory(vm.parseJsonAddress(dep, ".factory"));
        string[] memory tickers = vm.envString("TICKERS", ",");
        uint256 seed = vm.envOr("SEED_USDC", uint256(1e6));

        vm.startBroadcast(vm.envUint("DEPLOYER_PRIVATE_KEY"));
        IERC20(usdc).approve(address(morpho), type(uint256).max);
        for (uint256 i; i < tickers.length; i++) {
            string memory k = string.concat(".stocks.", tickers[i]);
            address token = vm.parseJsonAddress(dep, string.concat(k, ".token"));
            address feed = vm.parseJsonAddress(dep, string.concat(k, ".feed"));
            MarketParams memory mp = MarketParams(usdc, token, feed, irm, lltv);
            (,,,, uint128 lastUpdate,) = morpho.market(keccak256(abi.encode(mp)));
            if (lastUpdate == 0) morpho.createMarket(mp);
            factory.setLoanMarket(token, mp);
            if (seed != 0) morpho.supply(mp, seed, 0, vm.addr(vm.envUint("DEPLOYER_PRIVATE_KEY")), "");
            console2.log(tickers[i]);
            console2.logBytes32(keccak256(abi.encode(mp)));
        }
        vm.stopBroadcast();
    }
}
