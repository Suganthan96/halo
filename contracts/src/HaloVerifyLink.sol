// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {HaloVerify, ISignerRegistry} from "./HaloVerify.sol";

/// @title HaloVerifyLink
/// @notice Base Verify for vaults whose owner is not the wallet you verified with.
/// Base Verify ties your X account to the wallet you signed in with at verify.base.dev (e.g. your Base
/// Account). A HALO vault may be owned by another wallet you control (a device-passkey smart wallet).
/// `link` proves, on chain, that `wallet` is Base-Verified (the registry checks Base's signature) and then
/// marks `owner` verified. The attester (HALO's Selene) only relays after checking that the owner signed
/// "link my verification"; it cannot invent a verification, because the registry check is here.
/// Same policy as HaloVerify (provider "x", followers >= 0). One X account backs one owner in this
/// contract at a time: linking again moves it to the new owner. Owners verified in the first contract stay
/// verified (`previous`).
contract HaloVerifyLink {
    struct Condition {
        string name;
        string op;
        string value;
    }

    ISignerRegistry public immutable REGISTRY;
    HaloVerify public immutable previous;
    address public immutable attester;

    mapping(address human => bool) public verified;
    mapping(bytes32 identity => address) public identityOwner;
    mapping(address owner => bool) public linkedOwner;

    event Verified(address indexed human, bytes32 identityHash);
    event Unlinked(address indexed owner, bytes32 identityHash);
    event Linked(address indexed owner, address indexed verifiedWallet, bytes32 identityHash);

    error IdentityUsed();
    error AlreadyVerified();
    error NotAttester();

    constructor(address registry_, HaloVerify previous_, address attester_) {
        REGISTRY = ISignerRegistry(registry_);
        previous = previous_;
        attester = attester_;
    }

    function provider() external pure returns (string memory) {
        return "x";
    }

    function conditions() external pure returns (Condition[] memory c) {
        c = new Condition[](1);
        c[0] = Condition("followers", "gte", "0");
    }

    function cutoffBlock() external pure returns (uint256) {
        return 0;
    }

    /// @notice The verified wallet is the vault owner itself (anyone may relay; the signature binds `user`).
    function claimFor(address user, bytes32 identityHash, uint40 expiration, bytes calldata signature) external {
        REGISTRY.verifyVerification(user, identityHash, expiration, signature);
        _mark(user, identityHash);
    }

    /// @notice `wallet` is Base-Verified (checked here); its owner-approved link makes `owner` verified.
    function link(address owner, address wallet, bytes32 identityHash, uint40 expiration, bytes calldata signature)
        external
    {
        if (msg.sender != attester) revert NotAttester();
        REGISTRY.verifyVerification(wallet, identityHash, expiration, signature);
        // Re-linking moves the verification: the X account backs only the newest owner it linked.
        address old = identityOwner[identityHash];
        if (old != address(0) && old != owner && linkedOwner[old]) {
            verified[old] = false;
            linkedOwner[old] = false;
            identityOwner[identityHash] = address(0);
            emit Unlinked(old, identityHash);
        }
        _mark(owner, identityHash);
        linkedOwner[owner] = true;
        emit Linked(owner, wallet, identityHash);
    }

    function isVerified(address human) external view returns (bool) {
        return verified[human] || previous.isVerified(human);
    }

    function _mark(address user, bytes32 identityHash) internal {
        if (verified[user]) revert AlreadyVerified();
        if (identityOwner[identityHash] != address(0)) revert IdentityUsed();
        identityOwner[identityHash] = user;
        verified[user] = true;
        emit Verified(user, identityHash);
    }
}
