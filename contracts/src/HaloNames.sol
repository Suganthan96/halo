// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @title HaloNames
/// @notice ENS-compatible name registry + resolver on Base Sepolia (ENS itself is not deployed on Base,
/// and a Base contract cannot read Sepolia ENS). Names use the ENS namehash, and records use the ENS
/// resolver interfaces (text / addr / multicoin addr), so any ENS-aware reader works against it.
///
/// It holds, per user (`alice.halo.eth`):
///  - the agents' identities (Calliope sender, Selene signer) and the user's approval key,
///  - typed rules the vault enforces; loosening a rule waits 24 hours, tightening is instant,
///  - a guardian who can pause,
///  - the append-only decision log: `d42.alice.halo.eth` with `calliope.`, `selene.`, `you.`, `tx.` children.
contract HaloNames {
    using Strings for uint256;
    using Strings for address;

    // ------------------------------------------------------------------ types

    struct Rules {
        uint64 maxTradeUsd; // 6 decimals: largest single buy / borrow
        uint64 maxDailyUsd; // 6 decimals: buys + borrows per UTC day
        uint64 passkeyAboveUsd; // 6 decimals: above this, only the owner (passkey) may approve
        uint16 maxPositionBps; // largest weight one stock may reach after a buy
        uint16 maxLtvBps; // highest loan-to-value a borrow may reach
        uint32 allowedKinds; // bit (1 << kind) per plan kind
    }

    struct Agents {
        address calliope; // sends plans (tx sender)
        address selene; // EIP-712 signer that checked the plan
        address approvalKey; // device key that signs the human's approval
    }

    struct Decision {
        string kind; // BUY, SELL, BORROW, REPAY, PROTECT
        string headline; // "BUY $20 NVDAc"
        string calliope; // what Calliope proposed
        string seleneVerdict; // AGREE / AMEND
        string selene; // Selene's reason
        string approval; // how the human approved ("voice code 47", "double tap", "passkey")
        address approver; // key that signed the approval
        string result; // what the vault did
        bytes32 planHash; // EIP-712 digest that all three signed
    }

    // ---------------------------------------------------------------- storage

    bytes32 public immutable rootNode; // namehash("halo.eth")
    address public admin;
    address public registrar; // the vault factory

    mapping(bytes32 => address) private _owner;
    mapping(bytes32 => bytes32) public parentOf;
    mapping(bytes32 => string) public labelOf;
    mapping(bytes32 => mapping(string => string)) private _text;
    mapping(bytes32 => mapping(uint256 => bytes)) private _addr;
    mapping(address => mapping(address => bool)) public isApprovedForAll;
    /// @notice Decision nodes and their children can never be edited, except for one write-once tx hash.
    mapping(bytes32 => bool) public locked;

    mapping(bytes32 => Rules) private _rules;
    mapping(bytes32 => Rules) private _pendingRules;
    mapping(bytes32 => uint256) public pendingRulesReadyAt;
    mapping(bytes32 => Agents) private _agents;
    mapping(bytes32 => address) public guardianOf;
    mapping(bytes32 => bool) public paused;
    mapping(bytes32 => address) public vaultOf;
    mapping(bytes32 => uint256) public decisionCount;
    mapping(bytes32 => bytes32) public decisionUser; // decision node → user node

    uint256 public constant RULE_DELAY = 24 hours;
    uint256 private constant COIN_ETH = 60;
    /// @dev ENSIP-11 coin type for Base Sepolia (0x80000000 | 84532).
    uint256 public constant COIN_BASE_SEPOLIA = 0x80014a34;

    // ----------------------------------------------------------------- events

    // ENS-standard events (so ENS indexers understand them)
    event NewOwner(bytes32 indexed node, bytes32 indexed label, address owner);
    event Transfer(bytes32 indexed node, address owner);
    event TextChanged(bytes32 indexed node, string indexed indexedKey, string key, string value);
    event AddrChanged(bytes32 indexed node, address a);
    event AddressChanged(bytes32 indexed node, uint256 coinType, bytes newAddress);
    event ApprovalForAll(address indexed owner, address indexed operator, bool approved);
    // HALO events
    event UserRegistered(bytes32 indexed node, string label, address owner, address vault);
    event RulesChanged(bytes32 indexed node, Rules rules);
    event RulesQueued(bytes32 indexed node, Rules rules, uint256 readyAt);
    event RulesCancelled(bytes32 indexed node);
    event AgentsChanged(bytes32 indexed node, Agents agents);
    event GuardianChanged(bytes32 indexed node, address guardian);
    event Paused(bytes32 indexed node, address by);
    event Unpaused(bytes32 indexed node);
    event DecisionRecorded(bytes32 indexed user, uint256 indexed id, bytes32 node, string name, bytes32 planHash);

    // ----------------------------------------------------------------- errors

    error NotAuthorised();
    error Locked();
    error NameTaken();
    error EmptyLabel();
    error NotReady(uint256 readyAt);
    error NothingQueued();
    error AlreadySet();

    // ------------------------------------------------------------ constructor

    constructor(address admin_) {
        admin = admin_;
        bytes32 eth = keccak256(abi.encodePacked(bytes32(0), keccak256("eth")));
        rootNode = keccak256(abi.encodePacked(eth, keccak256("halo")));
        _owner[rootNode] = admin_;
        labelOf[rootNode] = "halo";
        labelOf[eth] = "eth";
        parentOf[rootNode] = eth;
        emit NewOwner(eth, keccak256("halo"), admin_);
    }

    // -------------------------------------------------------------- modifiers

    modifier authorised(bytes32 node) {
        if (!isAuthorised(node, msg.sender)) revert NotAuthorised();
        if (locked[node]) revert Locked();
        _;
    }

    function isAuthorised(bytes32 node, address who) public view returns (bool) {
        address o = _owner[node];
        return who == o || isApprovedForAll[o][who];
    }

    // ------------------------------------------------------------ ENS registry

    function owner(bytes32 node) external view returns (address) {
        return _owner[node];
    }

    function resolver(bytes32 node) external view returns (address) {
        return _owner[node] == address(0) ? address(0) : address(this);
    }

    function recordExists(bytes32 node) external view returns (bool) {
        return _owner[node] != address(0);
    }

    function setApprovalForAll(address operator, bool approved) external {
        isApprovedForAll[msg.sender][operator] = approved;
        emit ApprovalForAll(msg.sender, operator, approved);
    }

    function setOwner(bytes32 node, address newOwner) external authorised(node) {
        _owner[node] = newOwner;
        emit Transfer(node, newOwner);
    }

    function setSubnodeOwner(bytes32 node, string calldata label, address newOwner)
        external
        authorised(node)
        returns (bytes32 sub)
    {
        sub = _sub(node, label, newOwner);
    }

    function setRegistrar(address r) external {
        if (msg.sender != admin) revert NotAuthorised();
        if (registrar != address(0)) revert AlreadySet();
        registrar = r;
    }

    function transferAdmin(address a) external {
        if (msg.sender != admin) revert NotAuthorised();
        admin = a;
    }

    // ------------------------------------------------------------ ENS resolver

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0x01ffc9a7 // ERC-165
            || id == 0x59d1d43c // text(bytes32,string)
            || id == 0x3b3b57de // addr(bytes32)
            || id == 0xf1cb7e06 // addr(bytes32,uint256)
            || id == 0x691f3431; // name(bytes32)
    }

    function text(bytes32 node, string calldata key) external view returns (string memory) {
        return _text[node][key];
    }

    function addr(bytes32 node) public view returns (address payable) {
        bytes memory a = _addr[node][COIN_ETH];
        if (a.length == 0) return payable(address(0));
        return payable(address(bytes20(a)));
    }

    function addr(bytes32 node, uint256 coinType) external view returns (bytes memory) {
        return _addr[node][coinType];
    }

    function setText(bytes32 node, string calldata key, string calldata value) external authorised(node) {
        _setText(node, key, value);
    }

    function setAddr(bytes32 node, address a) external authorised(node) {
        _setAddr(node, a);
    }

    function setAddr(bytes32 node, uint256 coinType, bytes calldata a) external authorised(node) {
        _addr[node][coinType] = a;
        emit AddressChanged(node, coinType, a);
    }

    /// @notice Full dotted name of a node, e.g. "selene.d42.alice.halo.eth".
    function name(bytes32 node) public view returns (string memory n) {
        n = labelOf[node];
        bytes32 p = parentOf[node];
        while (p != bytes32(0)) {
            n = string.concat(n, ".", labelOf[p]);
            p = parentOf[p];
        }
    }

    function namehashOf(bytes32 parent, string memory label) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(parent, keccak256(bytes(label))));
    }

    // ------------------------------------------------------------- HALO users

    /// @notice Called by the vault factory: creates `label.halo.eth` for a new user.
    function registerUser(
        string calldata label,
        address userOwner,
        address vault,
        Agents calldata agents_,
        Rules calldata rules_,
        address guardian
    ) external returns (bytes32 node) {
        if (msg.sender != registrar) revert NotAuthorised();
        if (bytes(label).length == 0) revert EmptyLabel();
        node = namehashOf(rootNode, label);
        if (_owner[node] != address(0)) revert NameTaken();
        _sub(rootNode, label, userOwner);
        vaultOf[node] = vault;
        _agents[node] = agents_;
        _rules[node] = rules_;
        guardianOf[node] = guardian;
        _setAddr(node, vault); // alice.halo.eth resolves to her vault
        _setText(node, "halo.vault", vault.toHexString());
        emit UserRegistered(node, label, userOwner, vault);
        emit AgentsChanged(node, agents_);
        emit RulesChanged(node, rules_);
        emit GuardianChanged(node, guardian);
    }

    function rules(bytes32 node) external view returns (Rules memory) {
        return _rules[node];
    }

    function pendingRules(bytes32 node) external view returns (Rules memory r, uint256 readyAt) {
        return (_pendingRules[node], pendingRulesReadyAt[node]);
    }

    function agents(bytes32 node) external view returns (Agents memory) {
        return _agents[node];
    }

    /// @notice Tightening applies now. If any field loosens, the whole set waits RULE_DELAY.
    function setRules(bytes32 node, Rules calldata r) external authorised(node) {
        Rules memory c = _rules[node];
        bool looser = r.maxTradeUsd > c.maxTradeUsd || r.maxDailyUsd > c.maxDailyUsd
            || r.passkeyAboveUsd > c.passkeyAboveUsd || r.maxPositionBps > c.maxPositionBps
            || r.maxLtvBps > c.maxLtvBps || (r.allowedKinds & ~c.allowedKinds) != 0;
        if (!looser) {
            _rules[node] = r;
            delete _pendingRules[node];
            delete pendingRulesReadyAt[node];
            emit RulesChanged(node, r);
        } else {
            _pendingRules[node] = r;
            uint256 readyAt = block.timestamp + RULE_DELAY;
            pendingRulesReadyAt[node] = readyAt;
            emit RulesQueued(node, r, readyAt);
        }
    }

    function applyRules(bytes32 node) external {
        uint256 readyAt = pendingRulesReadyAt[node];
        if (readyAt == 0) revert NothingQueued();
        if (block.timestamp < readyAt) revert NotReady(readyAt);
        _rules[node] = _pendingRules[node];
        delete _pendingRules[node];
        delete pendingRulesReadyAt[node];
        emit RulesChanged(node, _rules[node]);
    }

    function cancelRules(bytes32 node) external {
        if (!isAuthorised(node, msg.sender) && msg.sender != guardianOf[node]) revert NotAuthorised();
        delete _pendingRules[node];
        delete pendingRulesReadyAt[node];
        emit RulesCancelled(node);
    }

    function setAgents(bytes32 node, Agents calldata a) external authorised(node) {
        _agents[node] = a;
        emit AgentsChanged(node, a);
    }

    function setGuardian(bytes32 node, address g) external authorised(node) {
        guardianOf[node] = g;
        emit GuardianChanged(node, g);
    }

    /// @notice The owner or the guardian can stop all agent actions at once.
    function pause(bytes32 node) external {
        if (!isAuthorised(node, msg.sender) && msg.sender != guardianOf[node]) revert NotAuthorised();
        paused[node] = true;
        emit Paused(node, msg.sender);
    }

    /// @notice Only the owner can resume.
    function unpause(bytes32 node) external authorised(node) {
        paused[node] = false;
        emit Unpaused(node);
    }

    // ----------------------------------------------------------- decision log

    /// @notice Writes `d<id>.<user>` and its four children. Only the user's vault can call it, and
    /// nothing written here can be changed afterwards.
    function recordDecision(bytes32 user, Decision calldata d) external returns (uint256 id, bytes32 node) {
        if (msg.sender != vaultOf[user] || msg.sender == address(0)) revert NotAuthorised();
        id = ++decisionCount[user];
        string memory label = string.concat("d", id.toString());
        node = _sub(user, label, address(this));
        decisionUser[node] = user;
        _setText(node, "halo.kind", d.kind);
        _setText(node, "description", d.headline);
        _setText(node, "halo.plan", uint256(d.planHash).toHexString(32));
        _setText(node, "halo.time", block.timestamp.toString());

        Agents memory a = _agents[user];
        bytes32 c = _sub(node, "calliope", address(this));
        _setAddr(c, a.calliope);
        _setText(c, "description", d.calliope);

        bytes32 s = _sub(node, "selene", address(this));
        _setAddr(s, a.selene);
        _setText(s, "halo.verdict", d.seleneVerdict);
        _setText(s, "description", d.selene);

        bytes32 y = _sub(node, "you", address(this));
        _setAddr(y, d.approver);
        _setText(y, "halo.approval", d.approval);

        bytes32 t = _sub(node, "tx", address(this));
        _setText(t, "halo.result", d.result);
        _setText(t, "halo.block", block.number.toString());

        locked[node] = true;
        locked[c] = true;
        locked[s] = true;
        locked[y] = true;
        locked[t] = true;
        emit DecisionRecorded(user, id, node, name(node), d.planHash);
    }

    /// @notice The transaction hash is only known after mining, so the vault may add it once.
    function attachTxHash(bytes32 dNode, string calldata txHash) external {
        bytes32 user = decisionUser[dNode];
        if (user == bytes32(0) || msg.sender != vaultOf[user]) revert NotAuthorised();
        bytes32 t = namehashOf(dNode, "tx");
        if (bytes(_text[t]["halo.txhash"]).length != 0) revert AlreadySet();
        _setText(t, "halo.txhash", txHash);
    }

    function decisionNode(bytes32 user, uint256 id) external pure returns (bytes32) {
        return keccak256(abi.encodePacked(user, keccak256(bytes(string.concat("d", Strings.toString(id))))));
    }

    // --------------------------------------------------------------- internal

    function _sub(bytes32 parent, string memory label, address newOwner) internal returns (bytes32 sub) {
        bytes32 lh = keccak256(bytes(label));
        sub = keccak256(abi.encodePacked(parent, lh));
        if (locked[sub]) revert Locked();
        if (parentOf[sub] == bytes32(0)) {
            parentOf[sub] = parent;
            labelOf[sub] = label;
        }
        _owner[sub] = newOwner;
        emit NewOwner(parent, lh, newOwner);
    }

    function _setText(bytes32 node, string memory key, string memory value) internal {
        _text[node][key] = value;
        emit TextChanged(node, key, key, value);
    }

    function _setAddr(bytes32 node, address a) internal {
        _addr[node][COIN_ETH] = abi.encodePacked(a);
        _addr[node][COIN_BASE_SEPOLIA] = abi.encodePacked(a);
        emit AddrChanged(node, a);
        emit AddressChanged(node, COIN_BASE_SEPOLIA, abi.encodePacked(a));
    }
}
