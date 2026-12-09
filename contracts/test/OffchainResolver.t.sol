// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {HaloOffchainResolver} from "../src/HaloOffchainResolver.sol";

contract OffchainResolverTest is Test {
    HaloOffchainResolver r;
    uint256 signerKey = 0xA11CE;

    function setUp() public {
        string[] memory u = new string[](1);
        u[0] = "https://example/api/ens/{sender}/{data}.json";
        r = new HaloOffchainResolver(u, vm.addr(signerKey));
    }

    function _sign(uint256 key, uint64 exp, bytes memory req, bytes memory res) internal view returns (bytes memory) {
        (uint8 v, bytes32 rr, bytes32 s) = vm.sign(key, r.makeSignatureHash(address(r), exp, req, res));
        return abi.encodePacked(rr, s, v);
    }

    function test_ResolveRedirectsToGateway() public {
        vm.expectPartialRevert(HaloOffchainResolver.OffchainLookup.selector);
        r.resolve(hex"0863616c6c696f70650468616c6f0365746800", abi.encodeWithSignature("addr(bytes32)", bytes32(0)));
    }

    function test_AcceptsSignedAnswerRejectsOthers() public {
        bytes memory req = abi.encodeWithSelector(r.resolve.selector, hex"00", hex"3b3b57de");
        bytes memory res = abi.encode(address(0xCA11));
        uint64 exp = uint64(block.timestamp + 300);
        assertEq(r.resolveWithProof(abi.encode(res, exp, _sign(signerKey, exp, req, res)), req), res);

        bytes memory wrongKey = _sign(0xB0B, exp, req, res);
        vm.expectRevert(HaloOffchainResolver.BadSigner.selector); // wrong key
        r.resolveWithProof(abi.encode(res, exp, wrongKey), req);

        bytes memory good = _sign(signerKey, exp, req, res);
        bytes memory other = abi.encodeWithSelector(r.resolve.selector, hex"01", hex"3b3b57de");
        vm.expectRevert(HaloOffchainResolver.BadSigner.selector); // answer for another request
        r.resolveWithProof(abi.encode(res, exp, good), other);

        vm.warp(block.timestamp + 301);
        bytes memory sig = _sign(signerKey, exp, req, res);
        vm.expectRevert(HaloOffchainResolver.Expired.selector);
        r.resolveWithProof(abi.encode(res, exp, sig), req);
    }
}
