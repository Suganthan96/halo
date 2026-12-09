// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface ISignerRegistry {
    function verifyVerification(address user, bytes32 identityHash, uint40 expiration, bytes calldata signature)
        external
        view;
}

/// @title HaloVerify
/// @notice Base Verify onchain consumer (same interface as BaseVerifyConsumer in the Base docs).
/// Policy: provider "x", condition verified == true. One verified X account can back only one address
/// (deduped on identityHash). HALO vaults may borrow only when their owner is verified here.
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
        c[0] = Condition("verified", "eq", "true");
    }

    function cutoffBlock() external pure returns (uint256) {
        return 0;
    }

    function claim(bytes32 identityHash, uint40 expiration, bytes calldata signature) external {
        if (verified[msg.sender]) revert AlreadyVerified();
        if (identityOwner[identityHash] != address(0)) revert IdentityUsed();
        // Reverts VerificationExpired / InvalidSignature / NotSigner; binds msg.sender as the wallet.
        REGISTRY.verifyVerification(msg.sender, identityHash, expiration, signature);
        identityOwner[identityHash] = msg.sender;
        verified[msg.sender] = true;
        emit Verified(msg.sender, identityHash);
    }

    function isVerified(address human) external view returns (bool) {
        return verified[human];
    }
}
