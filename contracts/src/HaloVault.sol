// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {HaloBasenames} from "./HaloBasenames.sol";
import {StockMarket} from "./StockMarket.sol";
import {IMorpho, MarketParams, MorphoLib} from "./interfaces/IMorpho.sol";
import {HaloVaultFactory} from "./HaloVaultFactory.sol";
import {HaloVerify} from "./HaloVerify.sol";

/// @title HaloVault
/// @notice One per user. Holds the user's USDC and stocks. Agents can move money only through
/// `execute`, and only when three parties signed the same EIP-712 plan:
///   1. Calliope — the transaction sender,
///   2. Selene   — an EIP-712 signature saying she checked it,
///   3. You      — your device approval key, or your passkey wallet (owner) above `passkeyAboveUsd`.
/// The vault then re-checks your rules from HaloBasenames, acts, and writes the decision to the ENS log.
/// Trades go through StockMarket at the real NAV; loans are real Morpho Blue positions (USDC borrowed
/// against stock collateral), so Morpho's own interest and liquidations apply.
contract HaloVault is EIP712, Initializable, ReentrancyGuardTransient {
    using SafeERC20 for IERC20;
    using Strings for uint256;

    uint8 public constant BUY = 1;
    uint8 public constant SELL = 2;
    uint8 public constant BORROW = 3;
    uint8 public constant REPAY = 4;
    uint8 public constant PROTECT = 5;

    struct Plan {
        uint8 kind;
        address stock;
        uint256 amount; // BUY/BORROW/REPAY: USDC (6 dec). SELL/PROTECT: stock units (8 dec)
        uint256 minOut; // slippage floor for trades
        uint256 collateral; // BORROW: stock units to post first
        uint256 nonce;
        uint256 deadline;
        bytes32 memoHash; // hash of the spoken/visible texts below
    }

    struct Memo {
        string headline;
        string calliope;
        string seleneVerdict;
        string selene;
        string approval;
    }

    bytes32 public constant PLAN_TYPEHASH = keccak256(
        "Plan(uint8 kind,address stock,uint256 amount,uint256 minOut,uint256 collateral,uint256 nonce,uint256 deadline,bytes32 memoHash)"
    );

    HaloBasenames public names;
    bytes32 public node; // alice.halo.eth
    IERC20 public usdc;
    StockMarket public market;
    HaloVaultFactory public factory;

    uint256 public nonce;
    bool private _protecting;
    mapping(uint256 day => uint256) public spentOnDay;

    event Executed(uint256 indexed nonce, uint8 kind, address stock, uint256 amount, uint256 out, uint256 decisionId);
    event Withdrawn(address indexed token, uint256 amount, address to);

    error NotOwner();
    error NotCalliope();
    error IsPaused();
    error Expired();
    error BadNonce(uint256 expected);
    error BadMemo();
    error SeleneDidNotSign();
    error ApprovalMissing();
    error PasskeyRequired(uint256 usd, uint256 passkeyAbove);
    error KindNotAllowed(uint8 kind);
    error OverTradeLimit(uint256 usd, uint256 max);
    error OverDailyLimit(uint256 usd, uint256 left);
    error OverPositionLimit(uint256 bps, uint256 max);
    error OverLtvLimit(uint256 bps, uint256 max);
    error EmptyPortfolio();
    error UnknownKind();
    error NoLoanMarket(address stock);
    error NotVerified();

    constructor() EIP712("HaloVault", "1") {
        _disableInitializers();
    }

    function initialize(HaloBasenames names_, bytes32 node_, IERC20 usdc_, StockMarket market_, HaloVaultFactory factory_)
        external
        initializer
    {
        names = names_;
        node = node_;
        usdc = usdc_;
        market = market_;
        factory = factory_;
    }

    function morpho() public view returns (IMorpho) {
        return factory.morpho();
    }

    function _loanMarket(address stock) internal view returns (MarketParams memory p) {
        p = factory.loanMarket(stock);
        if (p.loanToken == address(0)) revert NoLoanMarket(stock);
    }

    /// @notice Stock posted on Morpho for this vault (8 dec).
    function collateralOf(address stock) public view returns (uint256) {
        MarketParams memory p = factory.loanMarket(stock);
        if (p.loanToken == address(0)) return 0;
        (,, uint128 c) = morpho().position(MorphoLib.id(p), address(this));
        return c;
    }

    /// @notice USDC owed on the stock's Morpho market (6 dec, rounded up, interest up to the last accrual).
    function debtOf(address stock) public view returns (uint256) {
        MarketParams memory p = factory.loanMarket(stock);
        if (p.loanToken == address(0)) return 0;
        bytes32 id = MorphoLib.id(p);
        (, uint128 shares,) = morpho().position(id, address(this));
        if (shares == 0) return 0;
        (,, uint128 tba, uint128 tbs,,) = morpho().market(id);
        return MorphoLib.toAssetsUp(shares, tba, tbs);
    }

    /// @notice Loan-to-value on one stock's market, in bps.
    function ltvBps(address stock) public view returns (uint256) {
        uint256 d = debtOf(stock);
        if (d == 0) return 0;
        uint256 c = collateralOf(stock);
        if (c == 0) return type(uint256).max;
        return d * 10_000 / market.valueOf(stock, c);
    }

    // ------------------------------------------------------------------ views

    /// @notice The vault's owner is whoever owns `alice.halo.eth` (normally her Base Account passkey wallet).
    function owner() public view returns (address) {
        return names.owner(node);
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    function memoHash(Memo calldata m) public pure returns (bytes32) {
        return keccak256(
            abi.encode(
                keccak256(bytes(m.headline)),
                keccak256(bytes(m.calliope)),
                keccak256(bytes(m.seleneVerdict)),
                keccak256(bytes(m.selene)),
                keccak256(bytes(m.approval))
            )
        );
    }

    /// @notice The digest Selene and the user sign.
    function planDigest(Plan calldata p) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    PLAN_TYPEHASH, p.kind, p.stock, p.amount, p.minOut, p.collateral, p.nonce, p.deadline, p.memoHash
                )
            )
        );
    }

    /// @notice USD value (6 dec) of a plan, used for limits and the passkey threshold.
    function planUsd(Plan calldata p) public view returns (uint256) {
        if (p.kind == SELL || p.kind == PROTECT) return market.valueOf(p.stock, p.amount);
        return p.amount;
    }

    /// @notice Gross value (6 dec): USDC + stocks held here + collateral on Morpho (debt not subtracted).
    function portfolioValue() public view returns (uint256 v) {
        v = usdc.balanceOf(address(this));
        address[] memory list = market.stocks();
        for (uint256 i; i < list.length; i++) {
            v += holdingValue(list[i]);
        }
    }

    function holdingValue(address stock) public view returns (uint256) {
        uint256 amt = IERC20(stock).balanceOf(address(this)) + collateralOf(stock);
        return amt == 0 ? 0 : market.valueOf(stock, amt);
    }

    function today() public view returns (uint256) {
        return block.timestamp / 1 days;
    }

    // ----------------------------------------------------------------- execute

    function execute(Plan calldata p, Memo calldata m, bytes calldata seleneSig, bytes calldata userSig)
        external
        nonReentrant
        returns (uint256 out, uint256 decisionId)
    {
        HaloBasenames.Agents memory a = names.agents(node);
        if (msg.sender != a.calliope) revert NotCalliope();
        if (names.paused(node)) revert IsPaused();
        if (block.timestamp > p.deadline) revert Expired();
        if (p.nonce != nonce) revert BadNonce(nonce);
        if (memoHash(m) != p.memoHash) revert BadMemo();
        nonce = p.nonce + 1;

        bytes32 digest = planDigest(p);
        if (!SignatureChecker.isValidSignatureNow(a.selene, digest, seleneSig)) revert SeleneDidNotSign();

        HaloBasenames.Rules memory r = names.rules(node);
        if (r.allowedKinds & (uint32(1) << p.kind) == 0) revert KindNotAllowed(p.kind);

        uint256 usd = planUsd(p);
        address approver = _approver(a.approvalKey, digest, userSig, usd, r.passkeyAboveUsd);

        string memory result;
        (out, result) = _act(p, r, usd);

        decisionId = _record(p, m, approver, result, digest);
        emit Executed(p.nonce, p.kind, p.stock, p.amount, out, decisionId);
    }

    /// @notice Calliope adds the mined transaction hash to `tx.d<id>` once.
    function attachTxHash(uint256 decisionId, string calldata txHash) external {
        if (msg.sender != names.agents(node).calliope) revert NotCalliope();
        names.attachTxHash(names.decisionNode(node, decisionId), txHash);
    }

    // ------------------------------------------------------------ owner only

    function withdraw(address token, uint256 amount, address to) external nonReentrant {
        if (msg.sender != owner()) revert NotOwner();
        IERC20(token).safeTransfer(to, amount);
        emit Withdrawn(token, amount, to);
    }

    /// @notice Morpho itself refuses if this would leave the loan unhealthy.
    function withdrawCollateral(address stock, uint256 amount) external nonReentrant {
        if (msg.sender != owner()) revert NotOwner();
        morpho().withdrawCollateral(_loanMarket(stock), amount, address(this), address(this));
    }

    // -------------------------------------------------------------- internal

    function _approver(address approvalKey, bytes32 digest, bytes calldata sig, uint256 usd, uint256 passkeyAbove)
        internal
        view
        returns (address)
    {
        address o = owner();
        if (SignatureChecker.isValidSignatureNow(o, digest, sig)) return o;
        if (usd > passkeyAbove) revert PasskeyRequired(usd, passkeyAbove);
        if (approvalKey != address(0) && SignatureChecker.isValidSignatureNow(approvalKey, digest, sig)) {
            return approvalKey;
        }
        revert ApprovalMissing();
    }

    function _spend(uint256 usd, HaloBasenames.Rules memory r) internal {
        if (usd > r.maxTradeUsd) revert OverTradeLimit(usd, r.maxTradeUsd);
        uint256 d = today();
        uint256 spent = spentOnDay[d];
        if (spent + usd > r.maxDailyUsd) revert OverDailyLimit(usd, r.maxDailyUsd > spent ? r.maxDailyUsd - spent : 0);
        spentOnDay[d] = spent + usd;
    }

    function _act(Plan calldata p, HaloBasenames.Rules memory r, uint256 usd)
        internal
        returns (uint256 out, string memory result)
    {
        string memory sym = p.stock == address(0) ? "" : _symbol(p.stock);
        if (p.kind == BUY) {
            _spend(usd, r);
            uint256 total = portfolioValue();
            if (total == 0) revert EmptyPortfolio();
            uint256 bps = (holdingValue(p.stock) + usd) * 10_000 / total;
            if (bps > r.maxPositionBps) revert OverPositionLimit(bps, r.maxPositionBps);
            usdc.forceApprove(address(market), p.amount);
            out = market.buy(p.stock, p.amount, p.minOut, address(this));
            result = string.concat("bought ", _fmt(out, 8, 6), " ", sym, " for $", _fmt(p.amount, 6, 2));
        } else if (p.kind == SELL) {
            out = market.sell(p.stock, p.amount, p.minOut, address(this));
            result = string.concat("sold ", _fmt(p.amount, 8, 6), " ", sym, " for $", _fmt(out, 6, 2));
        } else if (p.kind == BORROW) {
            _spend(usd, r);
            HaloVerify v = factory.verify();
            if (address(v) != address(0) && !v.isVerified(owner())) revert NotVerified();
            market.price(p.stock); // fresh, non-zero price or revert
            MarketParams memory mp = _loanMarket(p.stock);
            IMorpho m = morpho();
            m.accrueInterest(mp);
            if (p.collateral != 0) {
                IERC20(p.stock).forceApprove(address(m), p.collateral);
                m.supplyCollateral(mp, p.collateral, address(this), "");
            }
            uint256 ltv = (debtOf(p.stock) + p.amount) * 10_000 / market.valueOf(p.stock, collateralOf(p.stock));
            if (ltv > r.maxLtvBps) revert OverLtvLimit(ltv, r.maxLtvBps);
            (out,) = m.borrow(mp, p.amount, 0, address(this), address(this));
            result = string.concat("borrowed $", _fmt(out, 6, 2), " on Morpho at ", _fmt(ltv, 2, 1), "% LTV");
            if (p.collateral != 0) result = string.concat(result, ", ", _fmt(p.collateral, 8, 6), " ", sym, " posted");
        } else if (p.kind == REPAY) {
            out = _repay(p.stock, p.amount);
            result = string.concat("repaid $", _fmt(out, 6, 2), " on Morpho, loan left $", _fmt(debtOf(p.stock), 6, 2));
        } else if (p.kind == PROTECT) {
            // Take stock back from Morpho, sell it at NAV, repay with the proceeds — in one transaction.
            MarketParams memory mp = _loanMarket(p.stock);
            IMorpho m = morpho();
            m.accrueInterest(mp);
            uint256 before = ltvBps(p.stock);
            uint256 sold = _protect(mp, p);
            uint256 afterLtv = ltvBps(p.stock);
            if (afterLtv > before) revert OverLtvLimit(afterLtv, before);
            out = sold;
            result = string.concat(
                "sold ", _fmt(p.amount, 8, 6), " ", sym, " collateral for $", _fmt(sold, 6, 2), ", LTV ",
                _fmt(before, 2, 1), "% -> ", _fmt(afterLtv, 2, 1), "%"
            );
        } else {
            revert UnknownKind();
        }
    }

    /// @dev Repays up to `amount`; repays by shares when clearing the whole loan so no dust is left.
    function _repay(address stock, uint256 amount) internal returns (uint256 paid) {
        MarketParams memory mp = _loanMarket(stock);
        IMorpho m = morpho();
        m.accrueInterest(mp);
        uint256 d = debtOf(stock);
        if (d == 0) return 0;
        usdc.forceApprove(address(m), amount < d ? amount : d);
        if (amount >= d) {
            (, uint128 shares,) = m.position(MorphoLib.id(mp), address(this));
            (paid,) = m.repay(mp, 0, shares, address(this), "");
        } else {
            (paid,) = m.repay(mp, amount, 0, address(this), "");
        }
    }

    /// @dev PROTECT as a flash deleverage: Morpho lowers the debt first, then calls `onMorphoRepay`, where
    /// the vault pulls the collateral (now allowed), sells it at NAV and pays Morpho. Works even when the
    /// loan is close to liquidation.
    function _protect(MarketParams memory mp, Plan calldata p) internal returns (uint256 sold) {
        IMorpho m = morpho();
        (sold,) = market.quoteSell(p.stock, p.amount);
        if (sold < p.minOut) revert StockMarket.Slippage(sold, p.minOut);
        uint256 d = debtOf(p.stock);
        bytes memory data = abi.encode(mp, p.stock, p.amount);
        _protecting = true;
        if (sold >= d) {
            (, uint128 shares,) = m.position(MorphoLib.id(mp), address(this));
            m.repay(mp, 0, shares, address(this), data);
        } else {
            m.repay(mp, sold, 0, address(this), data);
        }
        _protecting = false;
    }

    /// @notice Morpho repay callback (only during PROTECT).
    function onMorphoRepay(uint256 assets, bytes calldata data) external {
        IMorpho m = morpho();
        if (msg.sender != address(m) || !_protecting) revert NotOwner();
        (MarketParams memory mp, address stock, uint256 amount) = abi.decode(data, (MarketParams, address, uint256));
        m.withdrawCollateral(mp, amount, address(this), address(this));
        market.sell(stock, amount, 0, address(this));
        usdc.forceApprove(address(m), assets);
    }

    function _record(Plan calldata p, Memo calldata m, address approver, string memory result, bytes32 digest)
        internal
        returns (uint256 id)
    {
        (id,) = names.recordDecision(
            node,
            HaloBasenames.Decision({
                kind: _kindName(p.kind),
                headline: m.headline,
                calliope: m.calliope,
                seleneVerdict: m.seleneVerdict,
                selene: m.selene,
                approval: m.approval,
                approver: approver,
                result: result,
                planHash: digest
            })
        );
    }

    function _kindName(uint8 k) internal pure returns (string memory) {
        if (k == BUY) return "BUY";
        if (k == SELL) return "SELL";
        if (k == BORROW) return "BORROW";
        if (k == REPAY) return "REPAY";
        return "PROTECT";
    }

    function _symbol(address token) internal view returns (string memory s) {
        (bool ok, bytes memory ret) = token.staticcall(abi.encodeWithSignature("symbol()"));
        s = ok && ret.length >= 64 ? abi.decode(ret, (string)) : "";
    }

    /// @dev Fixed-point number to string with `places` decimals (truncated).
    function _fmt(uint256 v, uint8 decimals, uint8 places) internal pure returns (string memory) {
        uint256 unit = 10 ** decimals;
        string memory whole = (v / unit).toString();
        if (places == 0) return whole;
        uint256 frac = (v % unit) / 10 ** (decimals - places);
        bytes memory f = bytes(frac.toString());
        while (f.length < places) f = abi.encodePacked("0", f);
        return string.concat(whole, ".", string(f));
    }
}
