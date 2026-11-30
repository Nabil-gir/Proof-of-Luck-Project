// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

/// @notice Partie de l'ABI du coordinateur Chainlink VRF v2.5 utilisée par le jeu.
/// @dev La structure suit VRFV2PlusClient de @chainlink/contracts 2.0.0.
interface IVrfCoordinatorV2Plus {
    struct RandomWordsRequest {
        bytes32 keyHash;
        uint256 subId;
        uint16 requestConfirmations;
        uint32 callbackGasLimit;
        uint32 numWords;
        bytes extraArgs;
    }

    function requestRandomWords(RandomWordsRequest calldata request) external returns (uint256 requestId);
}
