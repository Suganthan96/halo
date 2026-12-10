// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {HaloBasenames, IL2Resolver, IBaseRegistrarController} from "./HaloBasenames.sol";

interface IHaloVaultView {
    function node() external view returns (bytes32);
}

/// @title HaloRejections
/// @notice The other half of HALO's decision log: plans that were turned down, so nothing moved on chain.
/// Each rejection becomes its own top-level Basename, `<n>-rejected.basetest.eth`, with who said no and why.
/// It only accepts a rejection signed by Selene (her key from selene.basetest.eth) or by the user (their device
/// approval key or their passkey wallet), so nobody can invent rejections for a vault.
contract HaloRejections is EIP712 {
    using Strings for uint256;
    using Strings for address;

    bytes32 public constant REJECTION_TYPEHASH = keccak256(
        "Rejection(address vault,bytes32 headlineHash,bytes32 reasonHash,uint8 by,uint256 nonce)"
    );
    uint8 public constant BY_SELENE = 1;
    uint8 public constant BY_USER = 2;

    HaloBasenames public immutable names;
    IL2Resolver public immutable resolver;
    IBaseRegistrarController public immutable controller;
    address public admin;

    uint256 public total;
    mapping(address vault => uint256) public nonces;
    mapping(uint256 id => bytes32) public rejectionNode;

    event Rejected(address indexed vault, uint256 indexed id, uint8 by, string name, string headline, string reason);

    error NotHaloVault();
    error BadSignature();
    error NotAdmin();

    constructor(HaloBasenames names_, address admin_) EIP712("HaloRejections", "1") {
        names = names_;
        resolver = names_.resolver();
        controller = names_.controller();
        admin = admin_;
    }

    receive() external payable {} // pays for the names

    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) {
        return this.onERC721Received.selector;
    }

    function digest(address vault, string calldata headline, string calldata reason, uint8 by, uint256 nonce)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(
            keccak256(abi.encode(REJECTION_TYPEHASH, vault, keccak256(bytes(headline)), keccak256(bytes(reason)), by, nonce))
        );
    }

    /// @notice Anyone may submit (normally Calliope's server); the signature decides whether it counts.
    function logRejection(address vault, string calldata headline, string calldata reason, uint8 by, bytes calldata sig)
        external
        returns (uint256 id, bytes32 node)
    {
        bytes32 user = IHaloVaultView(vault).node();
        if (names.vaultOf(user) != vault) revert NotHaloVault();
        bytes32 d = digest(vault, headline, reason, by, nonces[vault]++);
        HaloBasenames.Agents memory a = names.agents(user);
        bool ok = by == BY_SELENE
            ? SignatureChecker.isValidSignatureNow(a.selene, d, sig)
            : by == BY_USER
                && (
                    (a.approvalKey != address(0) && SignatureChecker.isValidSignatureNow(a.approvalKey, d, sig))
                        || SignatureChecker.isValidSignatureNow(names.owner(user), d, sig)
                );
        if (!ok) revert BadSignature();

        id = ++total;
        string memory label = string.concat(id.toString(), "-rejected");
        node = names.namehashOf(names.baseNode(), label);
        bool named;
        if (controller.available(label)) {
            uint256 price = controller.registerPrice(label, 365 days);
            if (address(this).balance >= price) {
                try controller.register{value: price}(
                    IBaseRegistrarController.RegisterRequest({
                        name: label,
                        owner: address(this),
                        duration: 365 days,
                        resolver: address(resolver),
                        data: new bytes[](0),
                        reverseRecord: false
                    })
                ) {
                    named = true;
                } catch {}
            }
        }
        if (named) {
            rejectionNode[id] = node;
            resolver.setAddr(node, vault);
            resolver.setText(node, "description", string.concat("REJECTED: ", headline));
            resolver.setText(node, "halo.kind", "REJECTED");
            resolver.setText(node, "halo.by", by == BY_SELENE ? "selene.basetest.eth" : "you");
            resolver.setText(node, "halo.reason", reason);
            resolver.setText(node, "halo.user", names.name(user));
            resolver.setText(node, "halo.vault", vault.toHexString());
            resolver.setText(node, "halo.time", block.timestamp.toString());
        }
        // Without ETH for the name (or if it was squatted) the rejection is still on chain as this event.
        emit Rejected(vault, id, by, named ? string.concat(label, ".basetest.eth") : "", headline, reason);
    }

    function withdrawEth(address payable to) external {
        if (msg.sender != admin) revert NotAdmin();
        to.transfer(address(this).balance);
    }
}
