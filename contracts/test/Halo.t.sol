// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {HaloStock} from "../src/HaloStock.sol";
import {NavMirrorFeed} from "../src/NavMirrorFeed.sol";
import {StockMarket} from "../src/StockMarket.sol";
import {HaloBasenames, IBaseRegistry, IL2Resolver} from "../src/HaloBasenames.sol";
import {HaloRejections} from "../src/HaloRejections.sol";
import {HaloVerify} from "../src/HaloVerify.sol";
import {IMorpho, MarketParams, MorphoLib} from "../src/interfaces/IMorpho.sol";
import {HaloVault} from "../src/HaloVault.sol";
import {HaloRevenue} from "../src/HaloRevenue.sol";
import {HaloVaultFactory} from "../src/HaloVaultFactory.sol";
import {StockLister, MirrorBatch} from "../src/StockLister.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// Runs on a fork of Base Sepolia against the real Morpho Blue, real Circle USDC, the real AdaptiveCurve IRM
/// and the real Base Verify registry. Only the stock token and its price mirror are HALO's (no real stock
/// tokens exist on Base Sepolia).
contract HaloTest is Test {
    IERC20 usdc = IERC20(0x036CbD53842c5426634e7929541eC2318f3dCF7e);
    IMorpho morpho = IMorpho(0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb);
    address constant IRM = 0x46415998764C29aB2a25CbeA6254146D50D22687;
    address constant BN_REGISTRY = 0x1493b2567056c2181630115660963E13A8E32735;
    address constant BN_RESOLVER = 0x6533C94869D28fAA8dF77cc63f9e2b2D6Cf77eBA;
    address constant BN_BASE_REGISTRAR = 0xA0c70ec36c010B55E3C434D6c6EbEEC50c705794;
    address constant BN_CONTROLLER = 0x49aE3cC2e3AA768B1e5654f5D3C6002144A59581;
    uint256 constant S = 9_000_000; // decision numbers start here on the fork (low ones exist on chain)
    string constant LABEL = "halotestalice"; // registered as halotestalice.basetest.eth on the fork
    address constant BASE_VERIFY = 0x4f15593fbF7e3491d15080e1610E7AF8deBA1a02;
    MarketParams mp;
    HaloVerify verify;
    HaloStock nvda;
    NavMirrorFeed feed;
    StockMarket market;
    HaloBasenames names;
    HaloVaultFactory factory;
    HaloVault vault;
    bytes32 alice;

    address admin = makeAddr("admin");
    uint256 calliopeKey = uint256(keccak256("halo.test.calliope"));
    uint256 seleneKey = uint256(keccak256("halo.test.selene"));
    uint256 approvalKey = uint256(keccak256("halo.test.approval"));
    uint256 ownerKey = uint256(keccak256("halo.test.owner"));
    address calliope;
    address selene;
    address approver;
    address owner;
    address guardian = makeAddr("guardian");

    function setUp() public {
        vm.createSelectFork(vm.envOr("BASE_SEPOLIA_RPC", string("https://sepolia.base.org")));
        calliope = vm.addr(calliopeKey);
        selene = vm.addr(seleneKey);
        approver = vm.addr(approvalKey);
        owner = vm.addr(ownerKey);

        vm.startPrank(admin);
        market = new StockMarket(usdc, admin);
        feed = new NavMirrorFeed("Coinbase NVDA", address(0x04689a41629776563E6822F76f2e57D148d28513), admin);
        feed.push(100e8, block.timestamp); // $100
        nvda = new HaloStock("NVIDIA (HALO testnet)", "NVDAc", address(market), address(0xb2));
        market.list(address(nvda), feed);
        deal(address(usdc), address(market), 100_000e6); // pays sellers

        // Real Basenames on Base Sepolia: HALO's names contract takes over calliope/selene.basetest.eth
        // (as the real agents do in production) and pays for users' names.
        names = new HaloBasenames(BN_REGISTRY, BN_RESOLVER, BN_CONTROLLER, BN_BASE_REGISTRAR, admin);
        vm.deal(address(names), 1 ether);
        vm.stopPrank();
        bytes32 cNode = names.calliopeNode();
        bytes32 sNode = names.seleneNode();
        address cOwner = IBaseRegistry(BN_REGISTRY).owner(cNode);
        address sOwner = IBaseRegistry(BN_REGISTRY).owner(sNode);
        vm.prank(cOwner);
        BnRegistry(BN_REGISTRY).setOwner(cNode, address(names));
        vm.prank(sOwner);
        BnRegistry(BN_REGISTRY).setOwner(sNode, address(names));
        vm.startPrank(admin);
        names.setAgentAddr(names.calliopeNode(), calliope);
        names.setAgentAddr(names.seleneNode(), selene);
        verify = new HaloVerify(BASE_VERIFY);
        factory = new HaloVaultFactory(names, usdc, market, morpho, HaloVerify(address(0)), calliope, selene, guardian, admin);
        names.setRegistrar(address(factory));
        names.setDecisionStart(S);

        // A real Morpho Blue market: borrow USDC against NVDAc, liquidation at 77% LTV.
        mp = MarketParams(address(usdc), address(nvda), address(feed), IRM, 0.77e18);
        morpho.createMarket(mp);
        factory.setLoanMarket(address(nvda), mp);
        deal(address(usdc), admin, 50_000e6);
        usdc.approve(address(morpho), type(uint256).max);
        morpho.supply(mp, 50_000e6, 0, admin, "");
        vm.stopPrank();

        vm.prank(owner);
        vault = HaloVault(factory.createVault(LABEL, approver));
        alice = vault.node();
        deal(address(usdc), address(vault), 1_000e6);
    }

    // ------------------------------------------------------------- helpers

    function memo() internal pure returns (HaloVault.Memo memory m) {
        m = HaloVault.Memo("BUY $20 NVDAc", "Buy $50 of Nvidia", "AMEND", "$50 breaks the 15% cap; $20 fits", "voice code 47");
    }

    function plan(uint8 kind, uint256 amount, uint256 collateral) internal view returns (HaloVault.Plan memory p) {
        p = HaloVault.Plan({
            kind: kind,
            stock: address(nvda),
            amount: amount,
            minOut: 0,
            collateral: collateral,
            nonce: vault.nonce(),
            deadline: vm.getBlockTimestamp() + 120,
            memoHash: vault.memoHash(memo())
        });
    }

    function sign(uint256 key, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function run(HaloVault.Plan memory p, uint256 userKey) internal returns (uint256 out, uint256 id) {
        bytes32 d = vault.planDigest(p);
        vm.prank(calliope);
        return vault.execute(p, memo(), sign(seleneKey, d), sign(userKey, d));
    }

    function expectRun(HaloVault.Plan memory p, uint256 userKey, bytes memory err) internal {
        bytes32 d = vault.planDigest(p);
        bytes memory s = sign(seleneKey, d);
        bytes memory u = sign(userKey, d);
        HaloVault.Memo memory m = memo();
        vm.prank(calliope);
        vm.expectRevert(err);
        vault.execute(p, m, s, u);
    }

    // --------------------------------------------------------------- names

    function test_NamesAndIdentity() public view {
        assertEq(names.name(alice), "halotestalice.basetest.eth");
        assertEq(names.owner(alice), owner);
        assertEq(vault.owner(), owner);
        IL2Resolver res = IL2Resolver(BN_RESOLVER);
        assertEq(IBaseRegistry(BN_REGISTRY).owner(alice), address(names)); // a real Basename, held by HALO
        assertEq(res.addr(alice), address(vault)); // halotestalice.basetest.eth → the vault
        assertEq(res.text(alice, "halo.maxTradeUsd"), "100"); // rules live as Basename text records
        assertEq(res.text(alice, "halo.maxLoanPct"), "40");
        assertEq(res.text(alice, "halo.allowed"), "BUY,SELL,BORROW,REPAY,PROTECT");
        HaloBasenames.Agents memory a = names.agents(alice); // read from calliope/selene.basetest.eth
        assertEq(a.calliope, calliope);
        assertEq(a.selene, selene);
        assertEq(a.approvalKey, approver);
        HaloBasenames.Rules memory r = names.rules(alice); // parsed back from the text records
        assertEq(r.maxTradeUsd, 100e6);
        assertEq(r.maxDailyUsd, 300e6);
        assertEq(r.passkeyAboveUsd, 50e6);
        assertEq(r.maxPositionBps, 1_500);
        assertEq(r.maxLtvBps, 4_000);
    }

    function test_NameTaken() public {
        vm.prank(makeAddr("bob"));
        vm.expectRevert(HaloBasenames.NameTaken.selector);
        factory.createVault(LABEL, address(1));
    }

    function test_AgentKeyRotationOnBasenameAppliesToVault() public {
        address newCalliope = makeAddr("newCalliope");
        bytes32 cNode = names.calliopeNode();
        vm.prank(admin);
        names.setAgentAddr(cNode, newCalliope);
        assertEq(names.agents(alice).calliope, newCalliope);
        expectRun(plan(1, 20e6, 0), approvalKey, abi.encodeWithSelector(HaloVault.NotCalliope.selector)); // old key out
    }

    // ------------------------------------------------------- three signatures

    function test_BuyWritesDecisionLog() public {
        (uint256 out, uint256 id) = run(plan(1, 20e6, 0), approvalKey);
        // $20 at $100 * 1.003 ask
        assertEq(out, uint256(20e6) * 1e10 / (100e8 * 10_030 / 10_000));
        assertEq(nvda.balanceOf(address(vault)), out);
        assertEq(id, S + 1);

        bytes32 d = names.decisionNode(alice, S + 1);
        assertEq(names.name(d), "9000001-calliope.basetest.eth"); // top-level: base.org shows it
        IL2Resolver res = IL2Resolver(BN_RESOLVER);
        assertEq(IBaseRegistry(BN_REGISTRY).owner(d), address(names)); // a real Basename sub-name
        assertEq(res.addr(d), address(vault));
        assertEq(res.text(d, "halo.kind"), "BUY");
        assertEq(res.text(d, "description"), "BUY $20 NVDAc");
        assertEq(res.text(d, "halo.verdict"), "AMEND");
        assertEq(res.text(d, "halo.approval"), "voice code 47");
        assertEq(res.text(d, "halo.result"), "bought 0.199401 NVDAc for $20.00");
        assertEq(res.text(d, "halo.user"), "halotestalice.basetest.eth");

        // tx hash can be attached once, then never changed
        vm.prank(calliope);
        vault.attachTxHash(S + 1, "0xabc");
        assertEq(res.text(d, "halo.txhash"), "0xabc");
        vm.prank(calliope);
        vm.expectRevert(HaloBasenames.AlreadySet.selector);
        vault.attachTxHash(S + 1, "0xdef");
    }

    function test_SquattedDecisionNameFallsBackAndTradeStillRuns() public {
        address squatter = makeAddr("squatter");
        vm.deal(squatter, 1 ether);
        bytes[] memory noData = new bytes[](0);
        vm.prank(squatter);
        BnController(BN_CONTROLLER).register{value: 0.01 ether}(
            BnController.RegisterRequest("9000001-calliope", squatter, 365 days, BN_RESOLVER, noData, false)
        );
        (uint256 out, uint256 id) = run(plan(1, 20e6, 0), approvalKey);
        assertGt(out, 0);
        bytes32 d = names.decisionNode(alice, id);
        assertEq(names.name(d), "9000001.calliope.basetest.eth");
        assertEq(IL2Resolver(BN_RESOLVER).text(d, "halo.kind"), "BUY");
    }

    function test_ExpiredOrLostNameFailsClosed() public {
        // a user's name lapsing (even inside the 90-day grace period) stops the vault
        uint256 exp = names.expiresAt(LABEL);
        vm.warp(exp + 1);
        bytes32 n = alice;
        assertTrue(names.paused(n));
        // renewing it (anyone can) brings it back
        vm.deal(address(names), 1 ether);
        names.renew(LABEL, 365 days);
        // the agents' names are also checked: still before their expiry?
        if (names.expiresAt("calliope") >= block.timestamp && names.expiresAt("selene") >= block.timestamp) {
            assertFalse(names.paused(n));
        }
    }

    function test_AgentNameTakenAwayFailsClosed() public {
        bytes32 cNode = names.calliopeNode();
        bytes32 n = alice;
        assertFalse(names.paused(n));
        vm.prank(address(names));
        BnRegistry(BN_REGISTRY).setOwner(cNode, makeAddr("thief"));
        assertTrue(names.paused(n));
        expectRun(plan(1, 20e6, 0), approvalKey, abi.encodeWithSelector(HaloVault.IsPaused.selector));
    }

    function test_DecisionNumberingContinues() public {
        HaloBasenames fresh = new HaloBasenames(BN_REGISTRY, BN_RESOLVER, BN_CONTROLLER, BN_BASE_REGISTRAR, address(this));
        fresh.setDecisionStart(41);
        assertEq(fresh.decisionTotal(), 41);
        vm.expectRevert(HaloBasenames.AlreadySet.selector);
        fresh.setDecisionStart(41);
    }

    function test_RejectionsAreLoggedAsBasenames() public {
        HaloRejections rej = new HaloRejections(names, address(this));
        vm.deal(address(rej), 1 ether);
        string memory h = "BUY $500 TSLAc";
        string memory why = "That would put 80% of your money in one stock; your limit is 15%.";
        bytes32 d = rej.digest(address(vault), h, why, 1, 0);
        (uint8 v, bytes32 r, bytes32 s_) = vm.sign(seleneKey, d);
        (uint256 id, bytes32 node) = rej.logRejection(address(vault), h, why, 1, abi.encodePacked(r, s_, v));
        assertEq(id, 1);
        IL2Resolver res = IL2Resolver(BN_RESOLVER);
        assertEq(res.text(node, "description"), "REJECTED: BUY $500 TSLAc");
        assertEq(res.text(node, "halo.by"), "selene.basetest.eth");
        assertEq(res.text(node, "halo.reason"), why);
        assertEq(res.addr(node), address(vault));

        // the user can log their own "no" with their device key
        d = rej.digest(address(vault), "SELL $5 NVDAc", "changed my mind", 2, 1);
        (v, r, s_) = vm.sign(approvalKey, d);
        rej.logRejection(address(vault), "SELL $5 NVDAc", "changed my mind", 2, abi.encodePacked(r, s_, v));

        // Calliope can't invent a rejection, and a signature can't be replayed
        d = rej.digest(address(vault), h, why, 1, 2);
        (v, r, s_) = vm.sign(calliopeKey, d);
        bytes memory bad = abi.encodePacked(r, s_, v);
        vm.expectRevert(HaloRejections.BadSignature.selector);
        rej.logRejection(address(vault), h, why, 1, bad);
        (v, r, s_) = vm.sign(seleneKey, rej.digest(address(vault), h, why, 1, 0));
        bytes memory replay = abi.encodePacked(r, s_, v);
        vm.expectRevert(HaloRejections.BadSignature.selector);
        rej.logRejection(address(vault), h, why, 1, replay);
    }

    function test_DecisionLogCannotBeEdited() public {
        run(plan(1, 20e6, 0), approvalKey);
        bytes32 d = names.decisionNode(alice, S + 1);
        // the record belongs to HALO's contract, which has no setter for decisions: nobody else can write it
        vm.prank(owner);
        vm.expectRevert();
        IL2Resolver(BN_RESOLVER).setText(d, "description", "something else");
        // nobody but the vault can record
        HaloBasenames.Decision memory fake;
        vm.prank(calliope);
        vm.expectRevert(HaloBasenames.NotAuthorised.selector);
        names.recordDecision(alice, fake);
    }

    function test_OnlyCalliopeSends() public {
        HaloVault.Plan memory p = plan(1, 20e6, 0);
        bytes32 d = vault.planDigest(p);
        bytes memory s = sign(seleneKey, d);
        bytes memory u = sign(approvalKey, d);
        HaloVault.Memo memory m = memo();
        vm.prank(selene);
        vm.expectRevert(HaloVault.NotCalliope.selector);
        vault.execute(p, m, s, u);
    }

    function test_SeleneMustSign() public {
        HaloVault.Plan memory p = plan(1, 20e6, 0);
        bytes32 d = vault.planDigest(p);
        bytes memory bad = sign(calliopeKey, d);
        bytes memory u = sign(approvalKey, d);
        HaloVault.Memo memory m = memo();
        vm.prank(calliope);
        vm.expectRevert(HaloVault.SeleneDidNotSign.selector);
        vault.execute(p, m, bad, u);
    }

    function test_HumanMustApprove() public {
        expectRun(plan(1, 20e6, 0), seleneKey, abi.encodeWithSelector(HaloVault.ApprovalMissing.selector));
    }

    function test_ChangedMemoRejected() public {
        HaloVault.Plan memory p = plan(1, 20e6, 0);
        bytes32 d = vault.planDigest(p);
        bytes memory s = sign(seleneKey, d);
        bytes memory u = sign(approvalKey, d);
        HaloVault.Memo memory m = memo();
        m.headline = "BUY $99 NVDAc";
        vm.prank(calliope);
        vm.expectRevert(HaloVault.BadMemo.selector);
        vault.execute(p, m, s, u);
    }

    function test_ReplayRejected() public {
        HaloVault.Plan memory p = plan(1, 20e6, 0);
        run(p, approvalKey);
        expectRun(p, approvalKey, abi.encodeWithSelector(HaloVault.BadNonce.selector, 1));
    }

    function test_Expired() public {
        HaloVault.Plan memory p = plan(1, 20e6, 0);
        vm.warp(vm.getBlockTimestamp() + 121);
        expectRun(p, approvalKey, abi.encodeWithSelector(HaloVault.Expired.selector));
    }

    function test_PasskeyAboveThreshold() public {
        // $80 > $50 passkey threshold: device key is not enough, owner (passkey wallet) is
        expectRun(plan(1, 80e6, 0), approvalKey, abi.encodeWithSelector(HaloVault.PasskeyRequired.selector, 80e6, 50e6));
        (uint256 out,) = run(plan(1, 80e6, 0), ownerKey);
        assertGt(out, 0);
        assertEq(IL2Resolver(BN_RESOLVER).text(names.decisionNode(alice, S + 1), "halo.approver"), vm.toLowercase(vm.toString(owner)));
    }

    // ---------------------------------------------------------------- rules

    function test_TradeLimit() public {
        expectRun(plan(1, 101e6, 0), ownerKey, abi.encodeWithSelector(HaloVault.OverTradeLimit.selector, 101e6, 100e6));
    }

    function test_PositionLimit() public {
        run(plan(1, 100e6, 0), ownerKey); // 10%
        // another $60 → 16% > 15%
        HaloVault.Plan memory p = plan(1, 60e6, 0);
        bytes32 d = vault.planDigest(p);
        bytes memory s = sign(seleneKey, d);
        bytes memory u = sign(ownerKey, d);
        HaloVault.Memo memory m = memo();
        vm.prank(calliope);
        vm.expectPartialRevert(HaloVault.OverPositionLimit.selector);
        vault.execute(p, m, s, u);
    }

    function test_DailyLimit() public {
        deal(address(usdc), address(vault), 2_000e6);
        run(plan(1, 100e6, 0), ownerKey);
        run(plan(1, 100e6, 0), ownerKey);
        run(plan(1, 100e6, 0), ownerKey);
        expectRun(plan(1, 1e6, 0), ownerKey, abi.encodeWithSelector(HaloVault.OverDailyLimit.selector, 1e6, 0));
        vm.warp(vm.getBlockTimestamp() + 1 days);
        run(plan(2, 1e8, 0), ownerKey); // selling is never capped by the daily limit
    }

    function test_LooseningWaits24h_TighteningIsInstant() public {
        HaloBasenames.Rules memory r = names.rules(alice);
        r.maxTradeUsd = 10e6;
        vm.prank(owner);
        names.setRules(alice, r);
        assertEq(names.rules(alice).maxTradeUsd, 10e6);

        r.maxTradeUsd = 500e6;
        vm.prank(owner);
        names.setRules(alice, r);
        assertEq(names.rules(alice).maxTradeUsd, 10e6);
        vm.expectRevert(abi.encodeWithSelector(HaloBasenames.NotReady.selector, vm.getBlockTimestamp() + 24 hours));
        names.applyRules(alice);
        vm.warp(vm.getBlockTimestamp() + 24 hours);
        names.applyRules(alice);
        assertEq(names.rules(alice).maxTradeUsd, 500e6);
    }

    function test_GuardianPause() public {
        vm.prank(guardian);
        names.pause(alice);
        expectRun(plan(1, 20e6, 0), approvalKey, abi.encodeWithSelector(HaloVault.IsPaused.selector));
        vm.prank(guardian);
        vm.expectRevert(HaloBasenames.NotAuthorised.selector);
        names.unpause(alice);
        vm.prank(owner);
        names.unpause(alice);
        run(plan(1, 20e6, 0), approvalKey);
    }

    function test_KindNotAllowed() public {
        HaloBasenames.Rules memory r = names.rules(alice);
        r.allowedKinds = uint32(1 << 2); // only SELL
        vm.prank(owner);
        names.setRules(alice, r);
        expectRun(plan(1, 20e6, 0), approvalKey, abi.encodeWithSelector(HaloVault.KindNotAllowed.selector, 1));
    }

    function test_StalePriceBlocksTrade() public {
        vm.warp(vm.getBlockTimestamp() + 27 hours);
        HaloVault.Plan memory p = plan(1, 20e6, 0);
        bytes32 d = vault.planDigest(p);
        bytes memory s = sign(seleneKey, d);
        bytes memory u = sign(approvalKey, d);
        HaloVault.Memo memory m = memo();
        vm.prank(calliope);
        vm.expectPartialRevert(StockMarket.StalePrice.selector);
        vault.execute(p, m, s, u);
    }

    // ------------------------------------------------- credit (real Morpho)

    function test_RealBaseVerifyRejectsBadSignature() public {
        vm.expectRevert(); // real SignerRegistry: InvalidSignature
        verify.claim(keccak256("x:alice"), uint40(vm.getBlockTimestamp() + 1 days), hex"1234");
        assertEq(verify.provider(), "x");
        assertEq(verify.conditions()[0].name, "followers");
    }

    function test_BorrowNeedsVerifiedOwnerWhenGateOn() public {
        vm.prank(admin);
        factory.setVerify(verify);
        run(plan(1, 100e6, 0), ownerKey);
        uint256 units = nvda.balanceOf(address(vault));
        HaloVault.Plan memory p = plan(3, 20e6, units);
        bytes32 d = vault.planDigest(p);
        bytes memory s = sign(seleneKey, d);
        bytes memory u = sign(approvalKey, d);
        HaloVault.Memo memory m = memo();
        vm.prank(calliope);
        vm.expectRevert(HaloVault.NotVerified.selector);
        vault.execute(p, m, s, u);
    }

    function _borrowSetup() internal returns (uint256 units) {
        run(plan(1, 100e6, 0), ownerKey); // ~1 NVDA
        units = nvda.balanceOf(address(vault));
        run(plan(3, 35e6, units), approvalKey); // borrow $35 against ~$99.7 → ~35%
    }

    function test_BorrowOnMorphoWithoutSelling() public {
        uint256 units = _borrowSetup();
        (, uint128 shares, uint128 coll) = morpho.position(MorphoLib.id(mp), address(vault));
        assertEq(coll, units);
        assertGt(shares, 0);
        assertEq(nvda.balanceOf(address(vault)), 0);
        assertApproxEqAbs(vault.debtOf(address(nvda)), 35e6, 1);
        assertLt(vault.ltvBps(address(nvda)), 3_600);
        assertEq(IL2Resolver(BN_RESOLVER).text(names.decisionNode(alice, S + 2), "halo.kind"), "BORROW");
    }

    function test_BorrowOverUserLtvRule() public {
        run(plan(1, 100e6, 0), ownerKey);
        uint256 units = nvda.balanceOf(address(vault));
        HaloVault.Plan memory p = plan(3, 45e6, units); // ~45% > user's 40%
        bytes32 d = vault.planDigest(p);
        bytes memory s = sign(seleneKey, d);
        bytes memory u = sign(approvalKey, d);
        HaloVault.Memo memory m = memo();
        vm.prank(calliope);
        vm.expectPartialRevert(HaloVault.OverLtvLimit.selector);
        vault.execute(p, m, s, u);
    }

    function test_MorphoInterestAccrues() public {
        _borrowSetup();
        uint256 before = vault.debtOf(address(nvda));
        vm.warp(vm.getBlockTimestamp() + 30 days);
        morpho.accrueInterest(mp);
        assertGt(vault.debtOf(address(nvda)), before);
    }

    function test_RepayFromRevenueOnBehalf() public {
        _borrowSetup();
        // x402 revenue router (anyone) repays on Morpho for the vault
        address router = makeAddr("x402");
        deal(address(usdc), router, 10e6);
        vm.startPrank(router);
        usdc.approve(address(morpho), type(uint256).max);
        morpho.repay(mp, 10e6, 0, address(vault), "");
        vm.stopPrank();
        assertApproxEqAbs(vault.debtOf(address(nvda)), 25e6, 2);
        run(plan(4, 30e6, 0), approvalKey); // more than owed → repays by shares: no dust
        assertEq(vault.debtOf(address(nvda)), 0);
    }

    // ------------------------------------------------- x402 revenue → repay

    function _revenue() internal returns (HaloRevenue rev, address box) {
        rev = new HaloRevenue(usdc, morpho, factory);
        box = rev.boxOf(address(vault));
    }

    function test_RevenueBoxRepaysLoanFromX402() public {
        _borrowSetup();
        (HaloRevenue rev, address box) = _revenue();
        address buyer = makeAddr("buyer-agent");
        deal(address(usdc), buyer, 10e6);
        vm.prank(buyer);
        usdc.transfer(box, 10e6); // what an x402 settlement does (EIP-3009 transfer to payTo)
        assertEq(box.code.length, 0); // box isn't deployed yet: payments can arrive first
        (uint256 repaid, uint256 forwarded) = rev.sweep(address(vault), address(nvda)); // anyone can call
        assertEq(repaid, 10e6);
        assertEq(forwarded, 0);
        assertApproxEqAbs(vault.debtOf(address(nvda)), 25e6, 2);
        assertGt(box.code.length, 0);
    }

    function test_RevenueClearsLoanAndForwardsRest() public {
        _borrowSetup();
        (HaloRevenue rev, address box) = _revenue();
        uint256 cashBefore = usdc.balanceOf(address(vault));
        deal(address(usdc), box, 50e6);
        (uint256 repaid, uint256 forwarded) = rev.sweep(address(vault), address(nvda));
        assertEq(vault.debtOf(address(nvda)), 0); // cleared by shares: no dust
        assertApproxEqAbs(repaid, 35e6, 2);
        assertEq(forwarded, 50e6 - repaid);
        assertEq(usdc.balanceOf(address(vault)), cashBefore + forwarded);
    }

    function test_RevenueWithoutLoanGoesToVault() public {
        (HaloRevenue rev, address box) = _revenue();
        uint256 cashBefore = usdc.balanceOf(address(vault));
        deal(address(usdc), box, 3e6);
        rev.sweep(address(vault), address(nvda));
        assertEq(usdc.balanceOf(address(vault)), cashBefore + 3e6);
    }

    function test_RevenueOnlyForHaloVaults() public {
        (HaloRevenue rev,) = _revenue();
        vm.expectRevert(HaloRevenue.NotHaloVault.selector);
        rev.sweep(makeAddr("not-a-vault"), address(nvda));
    }

    function test_ProtectLoanNearLiquidation() public {
        uint256 units = _borrowSetup();
        vm.prank(admin);
        feed.push(48e8, vm.getBlockTimestamp()); // −52% → LTV ~73%, close to Morpho's 77%
        uint256 before = vault.ltvBps(address(nvda));
        assertGt(before, 7_000);
        run(plan(5, units / 2, 0), approvalKey);
        assertLt(vault.ltvBps(address(nvda)), before);
        assertEq(IL2Resolver(BN_RESOLVER).text(names.decisionNode(alice, S + 3), "halo.kind"), "PROTECT");
    }

    function test_MorphoLiquidatesUnhealthyVault() public {
        uint256 units = _borrowSetup();
        vm.prank(admin);
        feed.push(40e8, vm.getBlockTimestamp()); // −60% → LTV ~88% > 77%
        address liq = makeAddr("liquidator");
        deal(address(usdc), liq, 100e6);
        vm.startPrank(liq);
        usdc.approve(address(morpho), type(uint256).max);
        (uint256 seized,) = morpho.liquidate(mp, address(vault), units / 4, 0, "");
        vm.stopPrank();
        assertEq(nvda.balanceOf(liq), seized);
        assertLt(vault.collateralOf(address(nvda)), units);
    }

    function test_HealthyCannotBeLiquidated() public {
        _borrowSetup();
        address liq = makeAddr("liquidator");
        deal(address(usdc), liq, 100e6);
        vm.startPrank(liq);
        usdc.approve(address(morpho), type(uint256).max);
        vm.expectRevert(bytes("position is healthy"));
        morpho.liquidate(mp, address(vault), 1e6, 0, "");
        vm.stopPrank();
    }

    function test_OwnerWithdraws() public {
        vm.prank(owner);
        vault.withdraw(address(usdc), 100e6, owner);
        assertEq(usdc.balanceOf(owner), 100e6);
        vm.prank(calliope);
        vm.expectRevert(HaloVault.NotOwner.selector);
        vault.withdraw(address(usdc), 1, calliope);
    }

    function test_FeedRejectsZeroAndOldAnswers() public {
        vm.startPrank(admin);
        vm.expectRevert(NavMirrorFeed.BadAnswer.selector);
        feed.push(0, vm.getBlockTimestamp());
        vm.expectRevert(NavMirrorFeed.OlderThanCurrent.selector);
        feed.push(1e8, vm.getBlockTimestamp() - 1);
        vm.stopPrank();
    }

    // ------------------------------------------------- bulk listing (StockLister + MirrorBatch)

    function test_StockListerListsWithRealMorphoMarketAndHandsBackOwnership() public {
        address relayer = makeAddr("relayer");
        vm.startPrank(admin);
        MirrorBatch mb = new MirrorBatch(relayer);
        StockLister lister = new StockLister(market, factory, morpho, address(usdc), IRM, 0.77e18, address(mb));
        market.transferOwnership(address(lister));
        factory.transferOwnership(address(lister));
        StockLister.Entry[] memory e = new StockLister.Entry[](2);
        e[0] = StockLister.Entry(address(0xB2000000000000000000000d8Ce462E99ee7A47B), "Advanced Micro Devices", "AMD");
        e[1] = StockLister.Entry(address(0xb20000000000000000000024170488e788CBbCb4), "Berkshire Hathaway B", "BRK.B");
        (address[] memory tokens, address[] memory feeds) = lister.add(e);
        lister.giveBack();
        vm.stopPrank();

        assertEq(Ownable(address(market)).owner(), admin);
        assertEq(Ownable(address(factory)).owner(), admin);
        assertEq(HaloStock(tokens[1]).symbol(), "BRK.Bc");
        assertEq(HaloStock(tokens[0]).mainnetToken(), address(0xB2000000000000000000000d8Ce462E99ee7A47B));
        MarketParams memory lm = factory.loanMarket(tokens[0]);
        assertEq(lm.collateralToken, tokens[0]);
        assertEq(lm.oracle, feeds[0]);
        (,,,, uint128 lastUpdate,) = morpho.market(keccak256(abi.encode(lm)));
        assertGt(lastUpdate, 0); // created on the real Morpho Blue

        // Prices: only the relayer, through MirrorBatch; one bad entry doesn't block the rest.
        NavMirrorFeed[] memory f = new NavMirrorFeed[](2);
        f[0] = NavMirrorFeed(feeds[0]);
        f[1] = NavMirrorFeed(feeds[1]);
        int256[] memory a = new int256[](2);
        a[0] = 434.7e8;
        a[1] = 0; // rejected by the feed
        uint256[] memory t = new uint256[](2);
        t[0] = block.timestamp;
        t[1] = block.timestamp;
        vm.expectRevert(MirrorBatch.NotOperator.selector);
        mb.pushMany(f, a, t);
        vm.prank(relayer);
        assertEq(mb.pushMany(f, a, t), 1);
        (uint256 p,) = market.price(tokens[0]);
        assertEq(p, 434.7e8);
    }
}

interface BnRegistry {
    function setOwner(bytes32 node, address owner) external;
}

interface BnController {
    struct RegisterRequest {
        string name;
        address owner;
        uint256 duration;
        address resolver;
        bytes[] data;
        bool reverseRecord;
    }

    function register(RegisterRequest calldata request) external payable;
}
