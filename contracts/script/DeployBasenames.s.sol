// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {HaloBasenames} from "../src/HaloBasenames.sol";
import {HaloVaultFactory} from "../src/HaloVaultFactory.sol";
import {HaloRevenue} from "../src/HaloRevenue.sol";
import {HaloVerify} from "../src/HaloVerify.sol";
import {StockMarket} from "../src/StockMarket.sol";
import {IMorpho, MarketParams} from "../src/interfaces/IMorpho.sol";

/// Moves HALO's identity, rules and decision log onto real Basenames (Base Sepolia):
/// HaloBasenames + a factory that uses it + all loan markets + HaloRevenue for the new factory.
/// The agents then hand calliope/selene.basetest.eth to HaloBasenames (web/scripts/basenames-handover.mjs).
///   forge script script/DeployBasenames.s.sol --rpc-url $BASE_SEPOLIA_RPC --broadcast --slow
contract DeployBasenames is Script {
    struct LM {
        address feed; // alphabetical (forge JSON decoding)
        address token;
    }

    function run() external {
        string memory dep = vm.readFile("deployments/base-sepolia.json");
        uint256 pk = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address admin = vm.addr(pk);
        IERC20 usdc = IERC20(vm.parseJsonAddress(dep, ".usdc"));
        IMorpho morpho = IMorpho(vm.parseJsonAddress(dep, ".morpho"));
        address irm = vm.parseJsonAddress(dep, ".irm");
        uint256 lltv = vm.parseJsonUint(dep, ".lltv");
        LM[] memory lms = abi.decode(vm.parseJson(vm.readFile("script/data/loan-markets.json")), (LM[]));

        vm.startBroadcast(pk);
        HaloBasenames names = new HaloBasenames(
            0x1493b2567056c2181630115660963E13A8E32735, // Basenames Registry (Base Sepolia)
            0x6533C94869D28fAA8dF77cc63f9e2b2D6Cf77eBA, // L2Resolver
            0x49aE3cC2e3AA768B1e5654f5D3C6002144A59581, // RegistrarController
            0xA0c70ec36c010B55E3C434D6c6EbEEC50c705794, // BaseRegistrar (expiries)
            admin
        );
        HaloVaultFactory factory = new HaloVaultFactory(
            names,
            usdc,
            StockMarket(vm.parseJsonAddress(dep, ".market")),
            morpho,
            HaloVerify(vm.parseJsonAddress(dep, ".verify")),
            vm.parseJsonAddress(dep, ".calliope"),
            vm.parseJsonAddress(dep, ".selene"),
            admin,
            admin
        );
        names.setRegistrar(address(factory));
        names.setDecisionStart(vm.envOr("DECISION_START", uint256(0))); // continue N-calliope numbering
        for (uint256 s; s < lms.length; s += 60) {
            uint256 n = lms.length - s < 60 ? lms.length - s : 60;
            address[] memory st = new address[](n);
            MarketParams[] memory ps = new MarketParams[](n);
            for (uint256 i; i < n; i++) {
                st[i] = lms[s + i].token;
                ps[i] = MarketParams(address(usdc), lms[s + i].token, lms[s + i].feed, irm, lltv);
            }
            factory.setLoanMarkets(st, ps);
        }
        HaloRevenue revenue = new HaloRevenue(usdc, morpho, factory);
        (bool ok,) = address(names).call{value: vm.envOr("NAMES_FUNDING", uint256(0.004 ether))}("");
        require(ok, "fund");
        vm.stopBroadcast();

        console2.log("names", address(names));
        console2.log("factory", address(factory));
        console2.log("implementation", factory.implementation());
        console2.log("revenue", address(revenue));
        console2.log("block", block.number);
    }
}
