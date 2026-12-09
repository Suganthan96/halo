// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IMorpho, MarketParams, MorphoLib} from "./interfaces/IMorpho.sol";
import {HaloVaultFactory} from "./HaloVaultFactory.sol";

/// @title RevenueBox
/// @notice One per vault: the x402 `payTo` address for that user's paid agent API. Anyone may `sweep`:
/// the USDC it holds first repays the vault's Morpho loan (on the vault's behalf, which only lowers
/// its debt), and whatever is left goes to the vault as cash. No user signature is needed because
/// the money can only go to the vault or to paying down the vault's own loan.
contract RevenueBox {
    using SafeERC20 for IERC20;

    HaloRevenue public revenue;
    address public vault;

    error AlreadyInitialized();
    error Empty();

    function initialize(address vault_) external {
        if (address(revenue) != address(0)) revert AlreadyInitialized();
        revenue = HaloRevenue(msg.sender);
        vault = vault_;
    }

    /// @param stock The collateral stock whose loan to repay first (address(0) = just forward to the vault).
    function sweep(address stock) external returns (uint256 repaid, uint256 forwarded) {
        IERC20 usdc = revenue.usdc();
        uint256 bal = usdc.balanceOf(address(this));
        if (bal == 0) revert Empty();

        if (stock != address(0)) {
            MarketParams memory mp = revenue.factory().loanMarket(stock);
            if (mp.loanToken == address(usdc)) {
                IMorpho m = revenue.morpho();
                m.accrueInterest(mp);
                bytes32 id = MorphoLib.id(mp);
                (, uint128 shares,) = m.position(id, vault);
                if (shares > 0) {
                    (,, uint128 tba, uint128 tbs,,) = m.market(id);
                    uint256 debt = MorphoLib.toAssetsUp(shares, tba, tbs);
                    usdc.forceApprove(address(m), bal < debt ? bal : debt);
                    if (bal >= debt) (repaid,) = m.repay(mp, 0, shares, vault, "");
                    else (repaid,) = m.repay(mp, bal, 0, vault, "");
                    usdc.forceApprove(address(m), 0);
                }
            }
        }

        forwarded = usdc.balanceOf(address(this));
        if (forwarded > 0) usdc.safeTransfer(vault, forwarded);
        revenue.notify(vault, stock, repaid, forwarded);
    }
}

/// @title HaloRevenue
/// @notice Deterministic RevenueBox per HALO vault (CREATE2 clone keyed by the vault). The box address
/// is known before it exists, so x402 payments can land there first; the first `sweep` deploys it.
contract HaloRevenue {
    IERC20 public immutable usdc;
    IMorpho public immutable morpho;
    HaloVaultFactory public immutable factory;
    address public immutable implementation;

    event BoxCreated(address indexed vault, address box);
    event Swept(address indexed vault, address indexed stock, uint256 repaid, uint256 forwarded);

    error NotHaloVault();
    error NotBox();

    constructor(IERC20 usdc_, IMorpho morpho_, HaloVaultFactory factory_) {
        usdc = usdc_;
        morpho = morpho_;
        factory = factory_;
        implementation = address(new RevenueBox());
    }

    function boxOf(address vault) public view returns (address) {
        return Clones.predictDeterministicAddress(implementation, bytes32(uint256(uint160(vault))));
    }

    /// @notice Deploys the vault's box if needed and sweeps it.
    function sweep(address vault, address stock) external returns (uint256 repaid, uint256 forwarded) {
        if (!factory.isVault(vault)) revert NotHaloVault();
        address box = boxOf(vault);
        if (box.code.length == 0) {
            Clones.cloneDeterministic(implementation, bytes32(uint256(uint160(vault))));
            RevenueBox(box).initialize(vault);
            emit BoxCreated(vault, box);
        }
        return RevenueBox(box).sweep(stock);
    }

    function notify(address vault, address stock, uint256 repaid, uint256 forwarded) external {
        if (msg.sender != boxOf(vault)) revert NotBox();
        emit Swept(vault, stock, repaid, forwarded);
    }
}
