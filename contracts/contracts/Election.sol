// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

/// @notice One election, one ballot box. The contract never stores personal data.
/// @dev The administrator can change the phase and add candidates. No function edits or deletes a vote.
contract Election is Ownable {
    enum Phase {
        Created,
        Registration,
        Voting,
        Closed,
        Tallied
    }

    Phase public phase;
    address public tokenSigner;
    bytes32 public electionId;
    uint256 public candidateCount;

    mapping(uint256 => string) public candidateNames;
    mapping(uint256 => uint256) private _tally;
    mapping(bytes32 => bool) public usedToken;

    event ElectionCreated(bytes32 indexed electionId, address admin, address tokenSigner);
    event RegistrationStarted();
    event CandidateAdded(uint256 indexed index, string name);
    event VotingStarted();
    event VoteCast(bytes32 indexed tokenId, uint256 candidate);
    event VotingEnded();
    event ResultsPublished();

    constructor(address admin, address tokenSigner_, bytes32 electionId_) Ownable(admin) {
        require(admin != address(0) && tokenSigner_ != address(0), "Non-zero addresses");
        tokenSigner = tokenSigner_;
        electionId = electionId_;
        phase = Phase.Created;
        emit ElectionCreated(electionId_, admin, tokenSigner_);
    }

    function beginRegistration() external onlyOwner {
        require(phase == Phase.Created, "Wrong phase");
        phase = Phase.Registration;
        emit RegistrationStarted();
    }

    function addCandidate(string calldata name) external onlyOwner {
        require(uint8(phase) < uint8(Phase.Voting), "Phase is not Voting or later");
        require(bytes(name).length > 0, "Name empty");
        uint256 index = candidateCount;
        candidateNames[index] = name;
        candidateCount = index + 1;
        emit CandidateAdded(index, name);
    }

    function startVoting() external onlyOwner {
        require(phase == Phase.Registration, "Wrong phase");
        require(candidateCount >= 2, "At least two candidates");
        phase = Phase.Voting;
        emit VotingStarted();
    }

    /// @param expiry Unix time. Included in the signed digest so a late call cannot drop it.
    function castVote(uint256 candidate, bytes32 tokenId, uint256 expiry, bytes calldata signature) external {
        require(phase == Phase.Voting, "Voting is not open");
        require(candidate < candidateCount, "Unknown candidate");
        require(!usedToken[tokenId], "Token already used");
        require(block.timestamp <= expiry, "Token expired");

        bytes32 digest = keccak256(abi.encodePacked(address(this), electionId, tokenId, expiry));
        require(_recover(digest, signature) == tokenSigner, "Invalid token");

        usedToken[tokenId] = true;
        _tally[candidate] += 1;
        emit VoteCast(tokenId, candidate);
    }

    function endVoting() external onlyOwner {
        require(phase == Phase.Voting, "Wrong phase");
        phase = Phase.Closed;
        emit VotingEnded();
    }

    function publishResults() external onlyOwner {
        require(phase == Phase.Closed, "Wrong phase");
        phase = Phase.Tallied;
        emit ResultsPublished();
    }

    /// @dev Official tally. Storage and VoteCast logs stay readable on a public chain while voting is open.
    function getTally(uint256 candidate) external view returns (uint256) {
        require(phase == Phase.Closed || phase == Phase.Tallied, "Results not available");
        require(candidate < candidateCount, "Unknown candidate");
        return _tally[candidate];
    }

    function _recover(bytes32 digest, bytes calldata signature) internal pure returns (address) {
        return ECDSA.recover(MessageHashUtils.toEthSignedMessageHash(digest), signature);
    }
}
