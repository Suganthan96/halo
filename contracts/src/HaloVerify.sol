// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title HaloVerify
/// @notice Base Verify onchain consumer. A person proves a verified X account once; one identity can back
/// only one address. HALO vaults may borrow only when their owner is verified.
/// Signatures come from POST https://verify.base.dev/v1/onchain_verifications and are checked by the
/// Base Verify SignerRegistry (Base Sepolia: 0x4f15593fbF7e3491d15080e1610E7AF8deBA1a02).
contract HaloVerify {
    address public immutable registry;
    mapping(address human => uint256) public verifiedUntil;
    mapping(bytes32 identity => address) public identityOwner;

    event Verified(address indexed human, bytes32 identityHash, uint256 until);

    error IdentityUsed();
    error VerificationFailed();

    constructor(address registry_) {
        registry = registry_;
    }

    function claim(bytes32 identityHash, uint40 expiration, bytes calldata signature) external {
        address used = identityOwner[identityHash];
        if (used != address(0) && used != msg.sender) revert IdentityUsed();
        (bool ok, bytes memory ret) = registry.call(
            abi.encodeWithSignature(
                "verifyVerification(address,bytes32,uint40,bytes)", msg.sender, identityHash, expiration, signature
            )
        );
        if (!ok || (ret.length >= 32 && !abi.decode(ret, (bool)))) revert VerificationFailed();
        identityOwner[identityHash] = msg.sender;
        verifiedUntil[msg.sender] = expiration;
        emit Verified(msg.sender, identityHash, expiration);
    }

    function isVerified(address human) external view returns (bool) {
        return verifiedUntil[human] >= block.timestamp;
    }
}
