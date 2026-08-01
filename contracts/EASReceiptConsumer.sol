// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;

interface IEAS {
    struct Attestation {
        bytes32 uid;
        bytes32 schema;
        uint64 time;
        uint64 expirationTime;
        uint64 revocationTime;
        bytes32 refUID;
        address recipient;
        address attester;
        bool revocable;
        bytes data;
    }

    function getAttestation(bytes32 uid) external view returns (Attestation memory);
}

contract EASReceiptConsumer {
    IEAS public immutable eas;
    bytes32 public immutable expectedSchema;
    address public immutable expectedIssuer;
    mapping(bytes32 => bool) public consumedCommitment;
    mapping(bytes32 => bool) public consumedUid;

    error InvalidReceipt();
    error AlreadyConsumed();
    error InvalidCommitment();

    event ReceiptConsumed(bytes32 indexed uid, bytes32 indexed receiptCommitment, address indexed recipient);

    constructor(IEAS eas_, bytes32 schema_, address issuer_) {
        eas = eas_;
        expectedSchema = schema_;
        expectedIssuer = issuer_;
    }

    function consume(bytes32 uid, bytes32 receiptCommitment) external {
        IEAS.Attestation memory receipt = eas.getAttestation(uid);
        if (receipt.uid != uid || receipt.schema != expectedSchema || receipt.attester != expectedIssuer || receipt.recipient != msg.sender || receipt.revocationTime != 0 || (receipt.expirationTime != 0 && receipt.expirationTime <= block.timestamp)) revert InvalidReceipt();
        (bytes32 encodedCommitment, bytes32 resultDigest, uint64 completedAt, uint8 outcome) = abi.decode(receipt.data, (bytes32, bytes32, uint64, uint8));
        if (encodedCommitment != receiptCommitment || resultDigest == bytes32(0) || completedAt == 0 || outcome != 1) revert InvalidCommitment();
        if (consumedUid[uid] || consumedCommitment[receiptCommitment]) revert AlreadyConsumed();
        consumedUid[uid] = true;
        consumedCommitment[receiptCommitment] = true;
        emit ReceiptConsumed(uid, receiptCommitment, msg.sender);
    }
}
