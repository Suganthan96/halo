// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {StockLister, MirrorBatch} from "../src/StockLister.sol";
import {StockMarket} from "../src/StockMarket.sol";
import {HaloVaultFactory} from "../src/HaloVaultFactory.sol";
import {IMorpho} from "../src/interfaces/IMorpho.sol";

/// Lists the Coinbase tokenized stocks in script/data/new-stocks.json (real Base-mainnet token addresses
/// from api.coinbase.com/v1/tokenized-stocks) with a real Morpho Blue USDC market each.
///   forge script script/AddStocks.s.sol --rpc-url $BASE_SEPOLIA_RPC --broadcast --slow
/// env: DEPLOYER_PRIVATE_KEY, MIRROR_ADDRESS (price relayer), BATCH (stocks per tx, default 5: Base caps a tx at ~16.7M gas)
contract AddStocks is Script {
    function run() external {
        string memory dep = vm.readFile("deployments/base-sepolia.json");
        StockMarket market = StockMarket(vm.parseJsonAddress(dep, ".market"));
        HaloVaultFactory factory = HaloVaultFactory(vm.parseJsonAddress(dep, ".factory"));
        StockLister.Entry[] memory all =
            abi.decode(vm.parseJson(vm.readFile(vm.envOr("DATA", string("script/data/new-stocks.json")))), (StockLister.Entry[]));
        uint256 batch = vm.envOr("BATCH", uint256(5));
        uint256 pk = vm.envUint("DEPLOYER_PRIVATE_KEY");

        vm.startBroadcast(pk);
        // Reuse LISTER (and its MirrorBatch) across chunked runs; deploy them on the first run.
        StockLister lister = StockLister(vm.envOr("LISTER", address(0)));
        if (address(lister) == address(0)) {
            MirrorBatch mb = new MirrorBatch(vm.envAddress("MIRROR_ADDRESS"));
            lister = new StockLister(
                market,
                factory,
                IMorpho(vm.parseJsonAddress(dep, ".morpho")),
                vm.parseJsonAddress(dep, ".usdc"),
                vm.parseJsonAddress(dep, ".irm"),
                vm.parseJsonUint(dep, ".lltv"),
                address(mb)
            );
        }
        if (Ownable(address(market)).owner() != address(lister)) Ownable(address(market)).transferOwnership(address(lister));
        if (Ownable(address(factory)).owner() != address(lister)) Ownable(address(factory)).transferOwnership(address(lister));
        string memory out = "[";
        for (uint256 s; s < all.length; s += batch) {
            uint256 n = all.length - s < batch ? all.length - s : batch;
            StockLister.Entry[] memory part = new StockLister.Entry[](n);
            for (uint256 i; i < n; i++) part[i] = all[s + i];
            (address[] memory tokens, address[] memory feeds) = lister.add(part);
            for (uint256 i; i < n; i++) out = _row(out, s + i == 0, part[i].ticker, tokens[i], feeds[i]);
        }
        lister.giveBack();
        vm.stopBroadcast();

        require(Ownable(address(market)).owner() == vm.addr(pk) && Ownable(address(factory)).owner() == vm.addr(pk), "ownership");
        vm.writeFile(vm.envOr("OUT", string("script/data/new-stocks.out.json")), string.concat(out, "]"));
        console2.log("mirrorBatch", lister.updater());
        console2.log("lister", address(lister));
    }

    function _row(string memory out, bool first, string memory ticker, address token, address feed)
        internal
        pure
        returns (string memory)
    {
        return string.concat(
            out, first ? "" : ",", '{"ticker":"', ticker, '","token":"', vm.toString(token), '","feed":"', vm.toString(feed), '"}'
        );
    }
}
