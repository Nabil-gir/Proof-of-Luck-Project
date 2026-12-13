// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IVrfCoordinatorV2Plus} from "../IVrfCoordinatorV2Plus.sol";
import {ProofOfLuck} from "../ProofOfLuck.sol";

/// @notice Coordinateur simulé pour Hardhat. Le test fournit explicitement le mot.
contract MockVrfCoordinator is IVrfCoordinatorV2Plus {
    uint256 public nextRequestId = 1;
    bool public rejectRequests;
    mapping(uint256 requestId => address game) public consumers;
    mapping(uint256 requestId => uint32 gasLimit) public limits;

    error RequestsUnavailable();
    error InvalidRequest();
    error LocalChainRequired();

    constructor() {
        if (block.chainid != 31337) revert LocalChainRequired();
    }

    /// @notice Simule une demande que le coordinateur refuse.
    function setRejectRequests(bool reject) external {
        rejectRequests = reject;
    }

    /// @notice Réserve un identifiant et mémorise le consommateur et le budget du callback.
    function requestRandomWords(RandomWordsRequest calldata request) public virtual returns (uint256 requestId) {
        if (rejectRequests) revert RequestsUnavailable();
        if (request.numWords != 1 || request.subId != 1 || request.requestConfirmations < 3
            || keccak256(request.extraArgs) != keccak256(abi.encodeWithSelector(0x92fd1338, true))) {
            revert InvalidRequest();
        }
        requestId = nextRequestId++;
        consumers[requestId] = msg.sender;
        limits[requestId] = request.callbackGasLimit;
    }

    /// @notice Livre le mot de test dans les limites de gas demandées pour le callback.
    function fulfill(uint256 requestId, uint256 word) external {
        address consumer = consumers[requestId];
        if (consumer == address(0)) revert InvalidRequest();
        uint256[] memory words = new uint256[](1);
        words[0] = word;
        ProofOfLuck(consumer).rawFulfillRandomWords{gas: limits[requestId]}(requestId, words);
    }
}
