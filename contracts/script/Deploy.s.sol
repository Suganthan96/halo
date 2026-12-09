// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {HaloStock} from "../src/HaloStock.sol";
import {NavMirrorFeed} from "../src/NavMirrorFeed.sol";
import {StockMarket} from "../src/StockMarket.sol";
import {HaloNames} from "../src/HaloNames.sol";
import {HaloVerify} from "../src/HaloVerify.sol";
import {IMorpho, MarketParams} from "../src/interfaces/IMorpho.sol";
import {HaloVaultFactory} from "../src/HaloVaultFactory.sol";

/// forge script script/Deploy.s.sol --rpc-url base_sepolia --broadcast
/// env: DEPLOYER_PRIVATE_KEY, CALLIOPE_ADDRESS, SELENE_ADDRESS, (optional) MIRROR_ADDRESS, SEED_USDC_PER_MARKET
/// Real on Base Sepolia: Circle USDC, Morpho Blue, AdaptiveCurve IRM, Base Verify. HALO-issued only where
/// nothing real exists on testnet: the stock tokens and their NAV mirror feeds.
contract Deploy is Script {
    address constant BASE_VERIFY_REGISTRY = 0x4f15593fbF7e3491d15080e1610E7AF8deBA1a02;
    address constant USDC = 0x036CbD53842c5426634e7929541eC2318f3dCF7e;
    address constant MORPHO = 0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb;
    address constant IRM = 0x46415998764C29aB2a25CbeA6254146D50D22687;
    uint256 constant LLTV = 0.77e18;

    struct S {
        string ticker;
        string name;
        address mainnetToken;
        address mainnetFeed;
        bool morpho; // has a Morpho USDC market on Base mainnet → mirror it
    }

    function stocks() internal pure returns (S[] memory l) {
        l = new S[](13);
        l[0] = S("NVDA", "NVIDIA", 0xb20000000000000000000078ee7ce2fE4908108C, 0x04689a41629776563E6822F76f2e57D148d28513, true);
        l[1] = S("AAPL", "Apple", 0xb200000000000000000000C2e324d24d7eEcd1fb, 0x787f13dEa48Db0897CbCDD985de77809D837F988, true);
        l[2] = S("TSLA", "Tesla", 0xb2000000000000000000001e800a7f5189430cD0, 0xFaf869185383a24F8cb00e27BdA6b63B9905DCb4, false);
        l[3] = S("MSFT", "Microsoft", 0xB200000000000000000000Ab99cFa739E253872B, 0xeB10A6c9aa7E537aEd766C08c35Dae35B321b18c, false);
        l[4] = S("AMZN", "Amazon", 0xb200000000000000000000d9192b6B456483C2E8, 0x06A8E4b3aBB3B7543d8396FB2B763d22820cB295, false);
        l[5] = S("GOOGL", "Alphabet", 0xb2000000000000000000002D0BA3164cc74f58B7, 0x5bF49E0ffA937CE2FfF033c739aD7C634c4D34F2, true);
        l[6] = S("META", "Meta Platforms", 0xb2000000000000000000008bC8786B856E61707C, 0x6526aE6797A76123638b863AeE4dD27Ba4E4b27D, true);
        l[7] = S("CRCL", "Circle", 0xB20000000000000000000019f6E7C675b73C2e4D, 0x0231cF2635D1E17bB5c2462cc7504Ba1fBd61f33, false);
        l[8] = S("ANT", "Anthropic", 0xb20000000000000000000016e38FD364d271Ba28, 0xeEDc7412E991a3F2BD693eb2aC7fB0F27d4660dA, false);
        l[9] = S("MSTR", "Strategy", 0xb2000000000000000000004884b426556b92883d, 0xB3cE282CD188b35DA0E38D8Bc7d58e33173D202a, false);
        l[10] = S("INTC", "Intel", 0xB2000000000000000000004AFF16039bA04bdFBc, 0xAB657C39bac0D5886250D70849e2E3E008F2EECB, false);
        l[11] = S("SNDK", "Sandisk", 0xb200000000000000000000397293Cb8cda9a10c5, 0x388b0dC46C0Fb05A74BeE0994fa5b02c6Fcca2eA, false);
        l[12] = S("SPCX", "SpaceX", 0xb2000000000000000000007b9fcbd005511aCBd5, 0x6A634B235903C4ad6376892180d6fF8612e3Fa68, true);
    }

    function run() external {
        uint256 pk = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address admin = vm.addr(pk);
        address calliope = vm.envAddress("CALLIOPE_ADDRESS");
        address selene = vm.envAddress("SELENE_ADDRESS");
        address mirror = vm.envOr("MIRROR_ADDRESS", admin);

        uint256 seed = vm.envOr("SEED_USDC_PER_MARKET", uint256(5e6));
        IERC20 usdc = IERC20(USDC);
        IMorpho morpho = IMorpho(MORPHO);

        vm.startBroadcast(pk);

        StockMarket market = new StockMarket(usdc, admin);
        HaloNames names = new HaloNames(admin);
        HaloVerify verify = new HaloVerify(BASE_VERIFY_REGISTRY);
        HaloVaultFactory factory =
            new HaloVaultFactory(names, usdc, market, morpho, verify, calliope, selene, admin, admin);
        names.setRegistrar(address(factory));
        usdc.approve(address(morpho), type(uint256).max);

        // Stand-in stocks + mirrored NAV feeds; real Morpho markets for the five Morpho lists on mainnet.
        S[] memory l = stocks();
        string memory stocksJson = "stocks";
        string memory out;
        for (uint256 i; i < l.length; i++) {
            NavMirrorFeed feed =
                new NavMirrorFeed(string.concat("Coinbase ", l[i].ticker, " (mirror)"), l[i].mainnetFeed, mirror);
            HaloStock st = new HaloStock(
                string.concat(l[i].name, " (HALO testnet)"), string.concat(l[i].ticker, "c"), address(market), l[i].mainnetToken
            );
            market.list(address(st), feed);
            string memory one = l[i].ticker;
            if (l[i].morpho) {
                MarketParams memory mp = MarketParams(USDC, address(st), address(feed), IRM, LLTV);
                morpho.createMarket(mp);
                factory.setLoanMarket(address(st), mp);
                if (seed != 0 && usdc.balanceOf(admin) >= seed) morpho.supply(mp, seed, 0, admin, "");
                vm.serializeBytes32(one, "morphoMarketId", keccak256(abi.encode(mp)));
            }
            vm.serializeAddress(one, "token", address(st));
            vm.serializeAddress(one, "feed", address(feed));
            vm.serializeAddress(one, "mainnetFeed", l[i].mainnetFeed);
            out = vm.serializeString(stocksJson, l[i].ticker, vm.serializeString(one, "symbol", string.concat(l[i].ticker, "c")));
        }

        // Agent identities: calliope.halo.eth and selene.halo.eth (ENSIP-26 agent records).
        bytes32 root = names.rootNode();
        names.setText(root, "description", "HALO: two AI agents in your ear that manage tokenized stocks on Base.");
        names.setText(root, "url", "https://github.com/Suganthan96/halo");
        bytes32 c = names.setSubnodeOwner(root, "calliope", admin);
        names.setAddr(c, calliope);
        names.setText(c, "description", "Calliope proposes: finds ideas and drafts plans. Sends plans to your vault.");
        names.setText(c, "agent-context", "Proposer. Model: Groq. Cannot move money without Selene's signature and your approval.");
        names.setText(c, "agent-endpoint[web]", "https://halo.app/api/talk");
        bytes32 s = names.setSubnodeOwner(root, "selene", admin);
        names.setAddr(s, selene);
        names.setText(s, "description", "Selene checks: tests every plan against your rules and signs only safe ones.");
        names.setText(s, "agent-context", "Checker. Model: OpenRouter. Signs EIP-712 plans the vault re-checks.");
        names.setText(s, "agent-endpoint[web]", "https://halo.app/api/talk");

        vm.stopBroadcast();

        string memory j = "deploy";
        vm.serializeUint(j, "chainId", block.chainid);
        vm.serializeUint(j, "block", block.number);
        vm.serializeAddress(j, "usdc", USDC);
        vm.serializeAddress(j, "morpho", MORPHO);
        vm.serializeAddress(j, "irm", IRM);
        vm.serializeUint(j, "lltv", LLTV);
        vm.serializeAddress(j, "verify", address(verify));
        vm.serializeAddress(j, "market", address(market));
        vm.serializeAddress(j, "names", address(names));
        vm.serializeAddress(j, "factory", address(factory));
        vm.serializeAddress(j, "vaultImplementation", factory.implementation());
        vm.serializeAddress(j, "calliope", calliope);
        vm.serializeAddress(j, "selene", selene);
        vm.serializeAddress(j, "mirror", mirror);
        vm.serializeAddress(j, "baseVerifyRegistry", BASE_VERIFY_REGISTRY);
        string memory json = vm.serializeString(j, "stocks", out);
        vm.writeJson(json, "./deployments/base-sepolia.json");
        console2.log("factory", address(factory));
    }
}
