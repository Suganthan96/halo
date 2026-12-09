// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {HaloBasenames} from "./HaloBasenames.sol";
import {HaloVault} from "./HaloVault.sol";
import {StockMarket} from "./StockMarket.sol";
import {HaloVerify} from "./HaloVerify.sol";
import {IMorpho, MarketParams} from "./interfaces/IMorpho.sol";

/// @title HaloVaultFactory
/// @notice Creates a user's vault (a minimal clone) and registers `label.halo.eth` in one call,
/// with HALO's Calliope and Selene as agents and safe default rules. Also the list of real Morpho Blue
/// markets (USDC loan, stock collateral) that vaults borrow from.
contract HaloVaultFactory is Ownable {
    HaloBasenames public immutable names;
    IERC20 public immutable usdc;
    StockMarket public immutable market;
    IMorpho public immutable morpho;
    HaloVerify public verify; // zero = no Base Verify gate
    address public immutable implementation;

    address public calliope;
    address public selene;
    address public guardian;
    HaloBasenames.Rules public defaultRules;

    mapping(address => bool) public isVault;
    mapping(address owner => address) public vaultOfOwner;
    mapping(address stock => MarketParams) private _loanMarket;

    event VaultCreated(address indexed owner, address vault, bytes32 node, string label);
    event AgentsUpdated(address calliope, address selene, address guardian);
    event LoanMarketSet(address indexed stock, bytes32 id);
    event VerifySet(address verify);

    error HasVault(address vault);

    constructor(
        HaloBasenames names_,
        IERC20 usdc_,
        StockMarket market_,
        IMorpho morpho_,
        HaloVerify verify_,
        address calliope_,
        address selene_,
        address guardian_,
        address owner_
    ) Ownable(owner_) {
        names = names_;
        usdc = usdc_;
        market = market_;
        morpho = morpho_;
        verify = verify_;
        implementation = address(new HaloVault());
        calliope = calliope_;
        selene = selene_;
        guardian = guardian_;
        defaultRules = HaloBasenames.Rules({
            maxTradeUsd: 100e6,
            maxDailyUsd: 300e6,
            passkeyAboveUsd: 50e6,
            maxPositionBps: 1_500,
            maxLtvBps: 4_000,
            allowedKinds: (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4) | (1 << 5)
        });
    }

    function setAgents(address calliope_, address selene_, address guardian_) external onlyOwner {
        calliope = calliope_;
        selene = selene_;
        guardian = guardian_;
        emit AgentsUpdated(calliope_, selene_, guardian_);
    }

    function setVerify(HaloVerify v) external onlyOwner {
        verify = v;
        emit VerifySet(address(v));
    }

    /// @notice Register the Morpho market vaults use to borrow USDC against `stock`.
    function setLoanMarket(address stock, MarketParams calldata p) external onlyOwner {
        _loanMarket[stock] = p;
        emit LoanMarketSet(stock, keccak256(abi.encode(p)));
    }

    /// @notice Batch form, to register many stocks' markets in one transaction.
    function setLoanMarkets(address[] calldata stocks, MarketParams[] calldata ps) external onlyOwner {
        for (uint256 i; i < stocks.length; i++) {
            _loanMarket[stocks[i]] = ps[i];
            emit LoanMarketSet(stocks[i], keccak256(abi.encode(ps[i])));
        }
    }

    function loanMarket(address stock) external view returns (MarketParams memory) {
        return _loanMarket[stock];
    }

    function setDefaultRules(HaloBasenames.Rules calldata r) external onlyOwner {
        defaultRules = r;
    }

    function createVault(string calldata label, address approvalKey) external returns (address vault) {
        return _create(msg.sender, label, approvalKey);
    }

    /// @notice Lets HALO onboard a user gaslessly; the user still owns the name and the vault.
    function createVaultFor(address owner_, string calldata label, address approvalKey) external returns (address) {
        return _create(owner_, label, approvalKey);
    }

    function _create(address owner_, string calldata label, address approvalKey) internal returns (address vault) {
        if (vaultOfOwner[owner_] != address(0)) revert HasVault(vaultOfOwner[owner_]);
        vault = Clones.clone(implementation);
        bytes32 node = names.registerUser(
            label,
            owner_,
            vault,
            HaloBasenames.Agents({calliope: calliope, selene: selene, approvalKey: approvalKey}),
            defaultRules,
            guardian
        );
        HaloVault(vault).initialize(names, node, usdc, market, this);
        isVault[vault] = true;
        vaultOfOwner[owner_] = vault;
        emit VaultCreated(owner_, vault, node, label);
    }
}
