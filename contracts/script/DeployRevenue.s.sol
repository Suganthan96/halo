// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IMorpho} from "../src/interfaces/IMorpho.sol";
import {HaloVaultFactory} from "../src/HaloVaultFactory.sol";
import {HaloRevenue} from "../src/HaloRevenue.sol";

/// x402 revenue → Morpho repay. One deterministic RevenueBox per vault (the x402 payTo).
contract DeployRevenue is Script {
    function run() external {
        string memory dep = vm.readFile("deployments/base-sepolia.json");
        address usdc = vm.parseJsonAddress(dep, ".usdc");
        address morpho = vm.parseJsonAddress(dep, ".morpho");
        address factory = vm.parseJsonAddress(dep, ".factory");
        vm.startBroadcast(vm.envUint("DEPLOYER_PRIVATE_KEY"));
        HaloRevenue rev = new HaloRevenue(IERC20(usdc), IMorpho(morpho), HaloVaultFactory(factory));
        vm.stopBroadcast();
        console.log("revenue", address(rev));
    }
}
