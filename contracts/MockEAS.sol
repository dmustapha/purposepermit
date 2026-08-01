// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;

import {IEAS} from "./EASReceiptConsumer.sol";

contract MockEAS is IEAS {
    mapping(bytes32 => Attestation) private receipts;

    function setAttestation(Attestation calldata receipt) external {
        receipts[receipt.uid] = receipt;
    }

    function getAttestation(bytes32 uid) external view returns (Attestation memory) {
        return receipts[uid];
    }
}
