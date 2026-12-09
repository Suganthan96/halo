// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {HaloVerify} from "../src/HaloVerify.sol";
import {HaloVaultFactory} from "../src/HaloVaultFactory.sol";

contract RedeployVerify is Script {
    function run() external {
        uint256 pk = vm.envUint("DEPLOYER_PRIVATE_KEY");
        HaloVaultFactory f = HaloVaultFactory(vm.parseJsonAddress(vm.readFile("./deployments/base-sepolia.json"), ".factory"));
        vm.startBroadcast(pk);
        HaloVerify v = new HaloVerify(0x4f15593fbF7e3491d15080e1610E7AF8deBA1a02);
        f.setVerify(v);
        vm.stopBroadcast();
        console2.log("verify", address(v));
    }
}
