// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

interface IBaseRegistry {
    function owner(bytes32 node) external view returns (address);
    function setSubnodeRecord(bytes32 node, bytes32 label, address owner, address resolver, uint64 ttl) external;
}

interface IRegistrySetOwner {
    function setOwner(bytes32 node, address owner) external;
}

interface IL2Resolver {
    function addr(bytes32 node) external view returns (address payable);
    function text(bytes32 node, string calldata key) external view returns (string memory);
    function setAddr(bytes32 node, address a) external;
    function setText(bytes32 node, string calldata key, string calldata value) external;
}

interface IBaseRegistrarController {
    struct RegisterRequest {
        string name;
        address owner;
        uint256 duration;
        address resolver;
        bytes[] data;
        bool reverseRecord;
    }

    function available(string calldata name) external view returns (bool);
    function registerPrice(string calldata name, uint256 duration) external view returns (uint256);
    function register(RegisterRequest calldata request) external payable;
    function renew(string calldata name, uint256 duration) external payable;
}

interface IBaseRegistrar {
    function nameExpires(uint256 id) external view returns (uint256);
}

/// @title HaloBasenames
/// @notice HALO's identity, rules and decision log, kept in real Basenames on Base Sepolia (`*.basetest.eth`,
/// Base's L2 registry + L2Resolver). It is the only writer of the names it owns, and the vault reads them back
/// from the L2Resolver on every trade:
///  - Agent identity: `calliope.basetest.eth` / `selene.basetest.eth` address records say who may send plans and
///    whose signature counts. Rotating a key there changes it for every vault at once.
///  - Rules: text records on the user's Basename (`alice.basetest.eth`), e.g. `halo.maxTradeUsd` = "100".
///    The vault parses them on every trade. Tightening is instant; loosening waits 24 hours.
///  - Decisions: `<n>-calliope.basetest.eth`, a top-level Basename (so base.org shows it) registered for each
///    executed plan in the same transaction as the trade, never editable afterwards (only a write-once tx hash).
/// Same interface the vault used with HaloNames, so the vault's checks are unchanged.
contract HaloBasenames {
    using Strings for uint256;
    using Strings for address;

    // ------------------------------------------------------------------ types (same as HaloNames)

    struct Rules {
        uint64 maxTradeUsd; // 6 decimals
        uint64 maxDailyUsd; // 6 decimals
        uint64 passkeyAboveUsd; // 6 decimals
        uint16 maxPositionBps;
        uint16 maxLtvBps;
        uint32 allowedKinds; // bit (1 << kind)
    }

    struct Agents {
        address calliope;
        address selene;
        address approvalKey;
    }

    struct Decision {
        string kind;
        string headline;
        string calliope;
        string seleneVerdict;
        string selene;
        string approval;
        address approver;
        string result;
        bytes32 planHash;
    }

    // ---------------------------------------------------------------- Basenames (Base Sepolia)

    IBaseRegistry public immutable registry;
    IL2Resolver public immutable resolver;
    IBaseRegistrarController public immutable controller;
    IBaseRegistrar public immutable baseRegistrar;
    /// @notice namehash("basetest.eth")
    bytes32 public immutable baseNode;
    /// @notice namehash("calliope.basetest.eth"): agent identity and parent of every decision.
    bytes32 public immutable calliopeNode;
    /// @notice namehash("selene.basetest.eth")
    bytes32 public immutable seleneNode;

    uint256 public constant RULE_DELAY = 24 hours;
    /// @notice Most this contract pays for one user's Basename (5+ letter names cost far less on testnet).
    uint256 public maxNamePrice = 0.002 ether;
    /// @notice How long new names are registered for. Anyone can extend any HALO name with `renew`.
    uint256 public nameDuration = 365 days;

    // ---------------------------------------------------------------- storage

    address public admin;
    address public registrar; // the vault factory

    mapping(bytes32 node => address) private _owner; // the human who owns the vault (passkey wallet)
    mapping(bytes32 node => address) public vaultOf;
    mapping(bytes32 node => string) public labelOf;
    mapping(bytes32 node => address) public guardianOf;
    mapping(bytes32 node => Rules) private _pendingRules;
    mapping(bytes32 node => uint256) public pendingRulesReadyAt;

    uint256 public decisionTotal; // n in n.calliope.basetest.eth
    mapping(bytes32 user => uint256) public decisionCount;
    mapping(bytes32 user => mapping(uint256 i => uint256 n)) public decisionOf; // user's i-th decision → n
    mapping(bytes32 dNode => address) public decisionVault;
    mapping(bytes32 dNode => bool) private _txAttached;
    mapping(uint256 id => bytes32) public decisionNodeOf;

    // ---------------------------------------------------------------- events / errors

    event UserRegistered(bytes32 indexed node, string label, address owner, address vault);
    event RulesChanged(bytes32 indexed node, Rules rules);
    event RulesQueued(bytes32 indexed node, Rules rules, uint256 readyAt);
    event Paused(bytes32 indexed node, address by);
    event Unpaused(bytes32 indexed node);
    event Renewed(string label, uint256 duration, uint256 expires);
    event DecisionRecorded(bytes32 indexed user, uint256 indexed id, bytes32 node, string name, bytes32 planHash);

    error NotAuthorised();
    error NameTaken();
    error NameTooExpensive(uint256 price);
    error BadLabel();
    error NotReady(uint256 readyAt);
    error NothingQueued();
    error AlreadySet();

    constructor(address registry_, address resolver_, address controller_, address baseRegistrar_, address admin_) {
        registry = IBaseRegistry(registry_);
        resolver = IL2Resolver(resolver_);
        controller = IBaseRegistrarController(controller_);
        baseRegistrar = IBaseRegistrar(baseRegistrar_);
        baseNode = namehashOf(namehashOf(bytes32(0), "eth"), "basetest");
        calliopeNode = namehashOf(baseNode, "calliope");
        seleneNode = namehashOf(baseNode, "selene");
        admin = admin_;
    }

    receive() external payable {} // pays for users' Basenames

    /// @dev Receives the agents' Basename NFTs so nobody else can reclaim their records.
    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) {
        return this.onERC721Received.selector;
    }

    modifier onlyAdmin() {
        if (msg.sender != admin) revert NotAuthorised();
        _;
    }

    function setRegistrar(address r) external onlyAdmin {
        registrar = r;
    }

    function setMaxNamePrice(uint256 p) external onlyAdmin {
        maxNamePrice = p;
    }

    function setNameDuration(uint256 d) external onlyAdmin {
        if (d < 365 days) revert BadLabel();
        nameDuration = d;
    }

    /// @notice Continue numbering after an earlier HALO contract (so `N-calliope` names are never reused).
    function setDecisionStart(uint256 n) external onlyAdmin {
        if (decisionTotal != 0) revert AlreadySet();
        decisionTotal = n;
    }

    /// @notice Rotate an agent's key: the new address on calliope/selene.basetest.eth applies to every vault.
    function setAgentAddr(bytes32 agentNode, address a) external onlyAdmin {
        if (agentNode != calliopeNode && agentNode != seleneNode) revert NotAuthorised();
        resolver.setAddr(agentNode, a);
    }

    /// @notice Public profile text on the agents' Basenames (description, url, agent-context, …).
    function setAgentText(bytes32 agentNode, string calldata key, string calldata value) external onlyAdmin {
        if (agentNode != calliopeNode && agentNode != seleneNode) revert NotAuthorised();
        resolver.setText(agentNode, key, value);
    }

    function withdrawEth(address payable to) external onlyAdmin {
        to.transfer(address(this).balance);
    }

    // ---------------------------------------------------------------- names

    function namehashOf(bytes32 parent, string memory label) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(parent, keccak256(bytes(label))));
    }

    function owner(bytes32 node) external view returns (address) {
        return _owner[node];
    }

    function text(bytes32 node, string calldata key) external view returns (string memory) {
        return resolver.text(node, key);
    }

    /// @notice `alice.basetest.eth` for users, `33-calliope.basetest.eth` for decisions.
    function name(bytes32 node) public view returns (string memory) {
        return string.concat(labelOf[node], ".basetest.eth");
    }

    // ---------------------------------------------------------------- users

    /// @notice Called by the vault factory: registers `label.basetest.eth` (owned by this contract, so only HALO's
    /// rules logic can write it), points it at the vault, and writes the starting rules as text records.
    function registerUser(
        string calldata label,
        address userOwner,
        address vault,
        Agents calldata agents_,
        Rules calldata rules_,
        address guardian
    ) external returns (bytes32 node) {
        if (msg.sender != registrar) revert NotAuthorised();
        if (bytes(label).length < 3) revert BadLabel();
        node = namehashOf(baseNode, label);
        if (vaultOf[node] != address(0)) revert NameTaken();
        if (registry.owner(node) != address(this)) {
            if (!controller.available(label)) revert NameTaken();
            uint256 price = controller.registerPrice(label, nameDuration);
            if (price > maxNamePrice) revert NameTooExpensive(price);
            controller.register{value: price}(
                IBaseRegistrarController.RegisterRequest({
                    name: label,
                    owner: address(this),
                    duration: nameDuration,
                    resolver: address(resolver),
                    data: new bytes[](0),
                    reverseRecord: false
                })
            );
        }
        _owner[node] = userOwner;
        vaultOf[node] = vault;
        labelOf[node] = label;
        guardianOf[node] = guardian;
        resolver.setAddr(node, vault); // alice.basetest.eth → her vault
        resolver.setText(node, "description", string.concat("HALO vault: Calliope proposes, Selene checks, ", label, " approves."));
        resolver.setText(node, "halo.owner", userOwner.toHexString());
        resolver.setText(node, "halo.vault", vault.toHexString());
        resolver.setText(node, "halo.approvalKey", agents_.approvalKey.toHexString());
        resolver.setText(node, "halo.agents", "calliope.basetest.eth, selene.basetest.eth");
        _writeRules(node, rules_);
        emit UserRegistered(node, label, userOwner, vault);
    }

    function isAuthorised(bytes32 node, address who) public view returns (bool) {
        return who == _owner[node] || who == vaultOf[node];
    }

    /// @notice Who may act: Calliope and Selene from their Basenames' address records, the approval key from
    /// the user's Basename.
    function agents(bytes32 node) external view returns (Agents memory a) {
        a.calliope = resolver.addr(calliopeNode);
        a.selene = resolver.addr(seleneNode);
        a.approvalKey = _parseAddress(resolver.text(node, "halo.approvalKey"));
    }

    /// @notice A vault is paused if its own Basename says so, if Calliope's does (HALO-wide kill switch), or if any
    /// name the vault trusts is no longer HALO's: expired (even in the grace period) or taken over by someone else.
    /// Fails closed, so a lapsed or stolen name can never be used to act.
    function paused(bytes32 node) external view returns (bool) {
        if (!held(calliopeNode, "calliope") || !held(seleneNode, "selene") || !held(node, labelOf[node])) return true;
        return _isTrue(resolver.text(node, "halo.paused")) || _isTrue(resolver.text(calliopeNode, "halo.paused"));
    }

    /// @notice True while this contract controls `label.basetest.eth` in Base's registry and the name hasn't expired.
    function held(bytes32 node, string memory label) public view returns (bool) {
        return registry.owner(node) == address(this) && expiresAt(label) >= block.timestamp;
    }

    function expiresAt(string memory label) public view returns (uint256) {
        return baseRegistrar.nameExpires(uint256(keccak256(bytes(label))));
    }

    /// @notice Anyone can keep a HALO name alive (agents, users, decisions). Pays Base's renewal fee; the controller
    /// refunds any excess to this contract.
    function renew(string calldata label, uint256 duration) external payable {
        uint256 price = controller.registerPrice(label, duration);
        if (msg.value < price && address(this).balance < price) revert NameTooExpensive(price);
        controller.renew{value: price}(label, duration);
        emit Renewed(label, duration, expiresAt(label));
    }

    function pause(bytes32 node) external {
        if (!isAuthorised(node, msg.sender) && msg.sender != guardianOf[node] && msg.sender != admin) revert NotAuthorised();
        bytes32 target = node == calliopeNode && msg.sender == admin ? calliopeNode : node;
        resolver.setText(target, "halo.paused", "true");
        emit Paused(target, msg.sender);
    }

    function unpause(bytes32 node) external {
        if (node == calliopeNode ? msg.sender != admin : msg.sender != _owner[node]) revert NotAuthorised();
        resolver.setText(node, "halo.paused", "");
        emit Unpaused(node);
    }

    // ---------------------------------------------------------------- rules (Basename text records)

    /// @notice Parsed from the user's Basename text records on every call.
    function rules(bytes32 node) public view returns (Rules memory r) {
        r.maxTradeUsd = uint64(_parseUnits(resolver.text(node, "halo.maxTradeUsd"), 6));
        r.maxDailyUsd = uint64(_parseUnits(resolver.text(node, "halo.maxDailyUsd"), 6));
        r.passkeyAboveUsd = uint64(_parseUnits(resolver.text(node, "halo.passkeyAboveUsd"), 6));
        r.maxPositionBps = uint16(_parseUnits(resolver.text(node, "halo.maxPositionPct"), 2));
        r.maxLtvBps = uint16(_parseUnits(resolver.text(node, "halo.maxLoanPct"), 2));
        r.allowedKinds = _parseKinds(resolver.text(node, "halo.allowed"));
    }

    function pendingRules(bytes32 node) external view returns (Rules memory r, uint256 readyAt) {
        return (_pendingRules[node], pendingRulesReadyAt[node]);
    }

    /// @notice Tightening applies now. If any field loosens, the whole set waits RULE_DELAY.
    function setRules(bytes32 node, Rules calldata r) external {
        if (!isAuthorised(node, msg.sender)) revert NotAuthorised();
        Rules memory c = rules(node);
        bool looser = r.maxTradeUsd > c.maxTradeUsd || r.maxDailyUsd > c.maxDailyUsd
            || r.passkeyAboveUsd > c.passkeyAboveUsd || r.maxPositionBps > c.maxPositionBps
            || r.maxLtvBps > c.maxLtvBps || (r.allowedKinds & ~c.allowedKinds) != 0;
        if (!looser) {
            delete _pendingRules[node];
            delete pendingRulesReadyAt[node];
            _writeRules(node, r);
        } else {
            _pendingRules[node] = r;
            uint256 readyAt = block.timestamp + RULE_DELAY;
            pendingRulesReadyAt[node] = readyAt;
            resolver.setText(node, "halo.pendingRulesAt", readyAt.toString());
            emit RulesQueued(node, r, readyAt);
        }
    }

    function applyRules(bytes32 node) external {
        uint256 readyAt = pendingRulesReadyAt[node];
        if (readyAt == 0) revert NothingQueued();
        if (block.timestamp < readyAt) revert NotReady(readyAt);
        Rules memory r = _pendingRules[node];
        delete _pendingRules[node];
        delete pendingRulesReadyAt[node];
        resolver.setText(node, "halo.pendingRulesAt", "");
        _writeRules(node, r);
    }

    function _writeRules(bytes32 node, Rules memory r) internal {
        resolver.setText(node, "halo.maxTradeUsd", _fmt(r.maxTradeUsd, 6));
        resolver.setText(node, "halo.maxDailyUsd", _fmt(r.maxDailyUsd, 6));
        resolver.setText(node, "halo.passkeyAboveUsd", _fmt(r.passkeyAboveUsd, 6));
        resolver.setText(node, "halo.maxPositionPct", _fmt(r.maxPositionBps, 2));
        resolver.setText(node, "halo.maxLoanPct", _fmt(r.maxLtvBps, 2));
        resolver.setText(node, "halo.allowed", _kindsText(r.allowedKinds));
        resolver.setText(
            node,
            "halo.rules",
            string.concat(
                "Max $", _fmt(r.maxTradeUsd, 6), " a trade, $", _fmt(r.maxDailyUsd, 6), " a day, ",
                _fmt(r.maxPositionBps, 2), "% in one stock, loans up to ", _fmt(r.maxLtvBps, 2),
                "% LTV, passkey above $", _fmt(r.passkeyAboveUsd, 6), "."
            )
        );
        emit RulesChanged(node, r);
    }

    // ---------------------------------------------------------------- decisions: n-calliope.basetest.eth

    event DecisionNameFallback(uint256 indexed id);

    /// @notice Registers `<n>-calliope.basetest.eth` and writes the decision on it. Only the user's vault can call it;
    /// nothing here is editable later. If the name was somehow taken, it uses `<n>.calliope.basetest.eth`, so a
    /// name squatter can never block a trade.
    function recordDecision(bytes32 user, Decision calldata d) external returns (uint256 id, bytes32 node) {
        if (msg.sender != vaultOf[user] || msg.sender == address(0)) revert NotAuthorised();
        id = ++decisionTotal;
        decisionOf[user][decisionCount[user]++] = id;
        node = _decisionName(id);
        decisionVault[node] = msg.sender;
        resolver.setAddr(node, msg.sender);
        resolver.setText(node, "description", d.headline);
        resolver.setText(node, "halo.kind", d.kind);
        resolver.setText(node, "halo.user", name(user));
        resolver.setText(node, "halo.agent", "calliope.basetest.eth");
        resolver.setText(node, "halo.vault", msg.sender.toHexString());
        resolver.setText(node, "halo.calliope", d.calliope);
        resolver.setText(node, "halo.verdict", d.seleneVerdict);
        resolver.setText(node, "halo.selene", d.selene);
        resolver.setText(node, "halo.approval", d.approval);
        resolver.setText(node, "halo.approver", d.approver.toHexString());
        resolver.setText(node, "halo.result", d.result);
        resolver.setText(node, "halo.plan", uint256(d.planHash).toHexString(32));
        resolver.setText(node, "halo.time", block.timestamp.toString());
        resolver.setText(node, "halo.block", block.number.toString());
        emit DecisionRecorded(user, id, node, name(node), d.planHash);
    }

    function _decisionName(uint256 id) internal returns (bytes32 node) {
        string memory label = string.concat(id.toString(), "-calliope");
        node = namehashOf(baseNode, label);
        if (registry.owner(node) != address(this)) {
            uint256 price = controller.available(label) ? controller.registerPrice(label, nameDuration) : type(uint256).max;
            bool ok;
            if (price <= maxNamePrice && address(this).balance >= price) {
                try controller.register{value: price}(
                    IBaseRegistrarController.RegisterRequest({
                        name: label,
                        owner: address(this),
                        duration: nameDuration,
                        resolver: address(resolver),
                        data: new bytes[](0),
                        reverseRecord: false
                    })
                ) {
                    ok = true;
                } catch {}
            }
            if (!ok) {
                label = id.toString();
                registry.setSubnodeRecord(calliopeNode, keccak256(bytes(label)), address(this), address(resolver), 0);
                node = namehashOf(calliopeNode, label);
                labelOf[node] = string.concat(label, ".calliope");
                decisionNodeOf[id] = node;
                emit DecisionNameFallback(id);
                return node;
            }
        }
        labelOf[node] = label;
        decisionNodeOf[id] = node;
    }

    /// @notice The tx hash is only known after mining, so the vault adds it once.
    function attachTxHash(bytes32 dNode, string calldata txHash) external {
        if (msg.sender != decisionVault[dNode] || msg.sender == address(0)) revert NotAuthorised();
        if (_txAttached[dNode]) revert AlreadySet();
        _txAttached[dNode] = true;
        resolver.setText(dNode, "halo.txhash", txHash);
    }

    /// @notice Node of decision `id` (the global n of `n-calliope.basetest.eth`).
    function decisionNode(bytes32, uint256 id) external view returns (bytes32) {
        return decisionNodeOf[id];
    }

    /// @notice Moves a name HALO holds to a new HALO contract (upgrades): registry record, plus the NFT if held.
    function handOver(address baseRegistrar, bytes32 node, string calldata label, address to) external onlyAdmin {
        uint256 tokenId = uint256(keccak256(bytes(label)));
        (bool ok, bytes memory ret) = baseRegistrar.staticcall(abi.encodeWithSignature("ownerOf(uint256)", tokenId));
        if (ok && ret.length == 32 && abi.decode(ret, (address)) == address(this)) {
            (ok,) = baseRegistrar.call(
                abi.encodeWithSignature("safeTransferFrom(address,address,uint256)", address(this), to, tokenId)
            );
            require(ok, "nft");
        }
        if (registry.owner(node) == address(this)) IRegistrySetOwner(address(registry)).setOwner(node, to);
    }

    // ---------------------------------------------------------------- parsing helpers

    /// @dev "12.5" with decimals=6 → 12_500_000. Empty or malformed → 0 (fails closed: a zero limit blocks).
    function _parseUnits(string memory s, uint8 decimals) internal pure returns (uint256 v) {
        bytes memory b = bytes(s);
        uint256 frac;
        bool dot;
        for (uint256 i; i < b.length; i++) {
            bytes1 c = b[i];
            if (c == ".") {
                if (dot) return 0;
                dot = true;
            } else if (c >= "0" && c <= "9") {
                if (dot) {
                    if (frac == decimals) continue; // truncate extra digits
                    frac++;
                }
                v = v * 10 + uint8(c) - 48;
            } else {
                return 0;
            }
        }
        v *= 10 ** (decimals - frac);
    }

    function _fmt(uint256 v, uint8 decimals) internal pure returns (string memory) {
        uint256 unit = 10 ** decimals;
        string memory whole = (v / unit).toString();
        uint256 frac = v % unit;
        if (frac == 0) return whole;
        bytes memory f = bytes(frac.toString());
        while (f.length < decimals) f = abi.encodePacked("0", f);
        uint256 n = f.length;
        while (n > 0 && f[n - 1] == "0") n--;
        bytes memory t = new bytes(n);
        for (uint256 i; i < n; i++) t[i] = f[i];
        return string.concat(whole, ".", string(t));
    }

    string[6] private KIND = ["", "BUY", "SELL", "BORROW", "REPAY", "PROTECT"];

    function _kindsText(uint32 k) internal view returns (string memory s) {
        for (uint8 i = 1; i <= 5; i++) {
            if (k & (uint32(1) << i) != 0) s = bytes(s).length == 0 ? KIND[i] : string.concat(s, ",", KIND[i]);
        }
    }

    function _parseKinds(string memory s) internal view returns (uint32 k) {
        bytes32 h;
        bytes memory b = bytes(s);
        uint256 start;
        for (uint256 i; i <= b.length; i++) {
            if (i == b.length || b[i] == ",") {
                bytes memory part = new bytes(i - start);
                for (uint256 j; j < part.length; j++) part[j] = b[start + j];
                h = keccak256(part);
                for (uint8 n = 1; n <= 5; n++) if (h == keccak256(bytes(KIND[n]))) k |= uint32(1) << n;
                start = i + 1;
            }
        }
    }

    function _parseAddress(string memory s) internal pure returns (address) {
        bytes memory b = bytes(s);
        if (b.length != 42 || b[0] != "0" || (b[1] != "x" && b[1] != "X")) return address(0);
        uint160 v;
        for (uint256 i = 2; i < 42; i++) {
            uint8 c = uint8(b[i]);
            uint8 d;
            if (c >= 48 && c <= 57) d = c - 48;
            else if (c >= 97 && c <= 102) d = c - 87;
            else if (c >= 65 && c <= 70) d = c - 55;
            else return address(0);
            v = v * 16 + d;
        }
        return address(v);
    }

    function _isTrue(string memory s) internal pure returns (bool) {
        return keccak256(bytes(s)) == keccak256("true");
    }
}
