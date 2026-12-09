// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title HaloOffchainResolver
/// @notice ENS resolver for halo.eth on Ethereum Sepolia that serves every HALO name from HaloNames on
/// Base Sepolia, using wildcard resolution (ENSIP-10) and CCIP-Read (EIP-3668), the same pattern as ENS's
/// reference offchain-resolver. `resolve` sends the client to HALO's gateway, which reads HaloNames on Base
/// Sepolia and signs the answer; `resolveWithProof` accepts it only if HALO's gateway signer signed it for
/// this exact request and it hasn't expired.
contract HaloOffchainResolver {
    error OffchainLookup(address sender, string[] urls, bytes callData, bytes4 callbackFunction, bytes extraData);
    error NotOwner();
    error BadSigner();
    error Expired();

    address public owner;
    string[] public urls;
    mapping(address => bool) public signers;

    event UrlsChanged(string[] urls);
    event SignerChanged(address signer, bool ok);

    constructor(string[] memory urls_, address signer) {
        owner = msg.sender;
        urls = urls_;
        signers[signer] = true;
        emit UrlsChanged(urls_);
        emit SignerChanged(signer, true);
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    function setUrls(string[] calldata u) external onlyOwner {
        urls = u;
        emit UrlsChanged(u);
    }

    function setSigner(address s, bool ok) external onlyOwner {
        signers[s] = ok;
        emit SignerChanged(s, ok);
    }

    function gatewayUrls() external view returns (string[] memory) {
        return urls;
    }

    /// @notice ENSIP-10. `name` is DNS-encoded; `data` is the resolver call (addr, text, …).
    function resolve(bytes calldata name, bytes calldata data) external view returns (bytes memory) {
        bytes memory callData = abi.encodeWithSelector(this.resolve.selector, name, data);
        revert OffchainLookup(address(this), urls, callData, this.resolveWithProof.selector, callData);
    }

    /// @notice EIP-3668 callback. response = abi.encode(result, expires, sig) from the gateway.
    function resolveWithProof(bytes calldata response, bytes calldata extraData) external view returns (bytes memory) {
        (bytes memory result, uint64 expires, bytes memory sig) = abi.decode(response, (bytes, uint64, bytes));
        if (expires < block.timestamp) revert Expired();
        address s = ECDSA.recover(makeSignatureHash(address(this), expires, extraData, result), sig);
        if (!signers[s]) revert BadSigner();
        return result;
    }

    /// @notice Same hash as ENS's reference SignatureVerifier.
    function makeSignatureHash(address target, uint64 expires, bytes memory request, bytes memory result)
        public
        pure
        returns (bytes32)
    {
        return keccak256(abi.encodePacked(hex"1900", target, expires, keccak256(request), keccak256(result)));
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0x9061b923 /* IExtendedResolver */ || id == 0x01ffc9a7; /* ERC-165 */
    }
}
