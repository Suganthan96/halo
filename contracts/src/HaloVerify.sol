// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface ISignerRegistry {
    function verifyVerification(address user, bytes32 identityHash, uint40 expiration, bytes calldata signature)
        external
        view;
}

/// @title HaloVerify
/// @notice Base Verify onchain consumer (same interface as BaseVerifyConsumer in the Base docs).
/// Policy: provider "x", condition followers >= 0, i.e. any real X account linked through Base Verify
/// (no paid blue check needed). One X account can back only one address (deduped on identityHash). HALO vaults may borrow only when their owner is verified here.
/// Flow: the user signs a SIWE message naming this contract (statement "Claim eligibility for a Base Verify
/// onchain benefit.", chainId 84532, resource eip155:84532:<this>) → POST /v1/onchain_verifications →
/// `claim(identityHash, expiration, signature)`.
contract HaloVerify {
    struct Condition {
        string name;
        string op;
        string value;
    }

    /// @notice Base Verify SignerRegistry (Base Sepolia 0x4f15593fbF7e3491d15080e1610E7AF8deBA1a02).
    ISignerRegistry public immutable REGISTRY;

    mapping(address human => bool) public verified;
    mapping(bytes32 identity => address) public identityOwner;

    event Verified(address indexed human, bytes32 identityHash);

    error IdentityUsed();
    error AlreadyVerified();

    constructor(address registry_) {
        REGISTRY = ISignerRegistry(registry_);
    }

    /// @notice Immutable policy, read by the Base Verify API.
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

    function claim(bytes32 identityHash, uint40 expiration, bytes calldata signature) external {
        _claim(msg.sender, identityHash, expiration, signature);
    }

    /// @notice Gasless claim relayed by HALO. Safe: the Base Verify signature is bound to `user` (and to this
    /// contract), so a relayer can only ever verify the wallet that signed the SIWE message.
    function claimFor(address user, bytes32 identityHash, uint40 expiration, bytes calldata signature) external {
        _claim(user, identityHash, expiration, signature);
    }

    function _claim(address user, bytes32 identityHash, uint40 expiration, bytes calldata signature) internal {
        if (verified[user]) revert AlreadyVerified();
        if (identityOwner[identityHash] != address(0)) revert IdentityUsed();
        // Reverts VerificationExpired / InvalidSignature / NotSigner.
        REGISTRY.verifyVerification(user, identityHash, expiration, signature);
        identityOwner[identityHash] = user;
        verified[user] = true;
        emit Verified(user, identityHash);
    }

    function isVerified(address human) external view returns (bool) {
        return verified[human];
    }
}
