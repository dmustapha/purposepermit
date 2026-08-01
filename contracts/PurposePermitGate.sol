// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {
    Nox,
    ebool,
    euint16,
    euint256,
    externalEuint16,
    externalEuint256
} from "@iexec-nox/nox-protocol-contracts/contracts/sdk/Nox.sol";

contract PurposePermitGate {
    struct Permit {
        address owner;
        address researcher;
        bytes32 analysisCommitment;
        euint16 purposeCode;
        euint256 remainingUses;
        euint256 expiresAt;
        bool exists;
    }

    mapping(bytes32 => Permit) private permits;
    mapping(bytes32 => mapping(bytes32 => ebool)) private evaluations;
    mapping(bytes32 => mapping(bytes32 => bool)) public settled;

    error PermitMissing();
    error PermitExists();
    error NotResearcher();
    error EvaluationExists();
    error EvaluationMissing();
    error PermitDenied();
    error PermitAlreadySettled();
    error TupleMismatch();

    event PermitCreated(bytes32 indexed permitId, address indexed researcher, bytes32 indexed analysisCommitment);
    event PermitSettled(bytes32 indexed permitId, bytes32 indexed nonceCommitment, address indexed requester, bytes32 analysisCommitment);

    function createPermit(
        bytes32 permitId,
        address researcher,
        bytes32 analysisCommitment,
        externalEuint16 encryptedPurpose,
        bytes calldata purposeProof,
        externalEuint256 encryptedUses,
        bytes calldata usesProof,
        externalEuint256 encryptedExpiry,
        bytes calldata expiryProof
    ) external {
        Permit storage permit = permits[permitId];
        if (permit.exists) revert PermitExists();
        permit.owner = msg.sender;
        permit.researcher = researcher;
        permit.analysisCommitment = analysisCommitment;
        permit.purposeCode = Nox.fromExternal(encryptedPurpose, purposeProof);
        permit.remainingUses = Nox.fromExternal(encryptedUses, usesProof);
        permit.expiresAt = Nox.fromExternal(encryptedExpiry, expiryProof);
        permit.exists = true;
        _persist(permit.purposeCode, msg.sender);
        _persist(permit.remainingUses, msg.sender);
        _persist(permit.expiresAt, msg.sender);
        emit PermitCreated(permitId, researcher, analysisCommitment);
    }

    function evaluate(
        bytes32 permitId,
        bytes32 nonceCommitment,
        bytes32 analysisCommitment,
        externalEuint16 encryptedRequestedPurpose,
        bytes calldata requestProof
    ) external {
        Permit storage permit = permits[permitId];
        if (!permit.exists) revert PermitMissing();
        if (msg.sender != permit.researcher) revert NotResearcher();
        if (permit.analysisCommitment != analysisCommitment) revert TupleMismatch();
        if (Nox.isInitialized(evaluations[permitId][nonceCommitment])) revert EvaluationExists();
        ebool authorized = _evaluatePurpose(permit, encryptedRequestedPurpose, requestProof);
        (, euint256 decremented) = Nox.safeSub(permit.remainingUses, Nox.toEuint256(1));
        permit.remainingUses = Nox.select(authorized, decremented, permit.remainingUses);
        _persist(permit.remainingUses, permit.owner);
        evaluations[permitId][nonceCommitment] = authorized;
        Nox.allowThis(authorized);
        Nox.allowPublicDecryption(authorized);
    }

    function finalizePermit(
        bytes32 permitId,
        bytes32 nonceCommitment,
        bytes32 analysisCommitment,
        bytes calldata decryptionProof
    ) external {
        Permit storage permit = permits[permitId];
        if (!permit.exists) revert PermitMissing();
        if (msg.sender != permit.researcher || permit.analysisCommitment != analysisCommitment) revert TupleMismatch();
        if (settled[permitId][nonceCommitment]) revert PermitAlreadySettled();
        ebool result = evaluations[permitId][nonceCommitment];
        if (!Nox.isInitialized(result)) revert EvaluationMissing();
        if (!Nox.publicDecrypt(result, decryptionProof)) revert PermitDenied();
        settled[permitId][nonceCommitment] = true;
        emit PermitSettled(permitId, nonceCommitment, msg.sender, analysisCommitment);
    }

    function evaluationHandle(bytes32 permitId, bytes32 nonceCommitment) external view returns (ebool) {
        return evaluations[permitId][nonceCommitment];
    }

    function remainingUsesHandle(bytes32 permitId) external view returns (euint256) {
        return permits[permitId].remainingUses;
    }

    function _evaluatePurpose(
        Permit storage permit,
        externalEuint16 encryptedRequestedPurpose,
        bytes calldata requestProof
    ) private returns (ebool) {
        euint16 requested = Nox.fromExternal(encryptedRequestedPurpose, requestProof);
        ebool hasUses = Nox.gt(permit.remainingUses, Nox.toEuint256(0));
        ebool unexpired = Nox.gt(permit.expiresAt, Nox.toEuint256(block.timestamp));
        euint16 afterQuota = Nox.select(hasUses, requested, Nox.toEuint16(0));
        euint16 afterExpiry = Nox.select(unexpired, afterQuota, Nox.toEuint16(0));
        return Nox.eq(afterExpiry, permit.purposeCode);
    }

    function _persist(euint16 value, address viewer) private {
        Nox.allowThis(value);
        Nox.addViewer(value, viewer);
    }

    function _persist(euint256 value, address viewer) private {
        Nox.allowThis(value);
        Nox.addViewer(value, viewer);
    }
}
