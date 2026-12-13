// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {MockVrfCoordinator} from "./MockVrfCoordinator.sol";
import {ProofOfLuck} from "../ProofOfLuck.sol";

/// @notice Sur Hardhat, teste un seul rappel de play pendant la première demande VRF.
contract ReentrantVrfMock is MockVrfCoordinator {
    error UnexpectedNestedGame(uint256 gameId);
    event NestedPlayRejected(bytes reason);

    function requestRandomWords(RandomWordsRequest calldata request) public override returns (uint256 requestId) {
        requestId = super.requestRandomWords(request);
        if (requestId == 1) {
            // Conserver le motif du refus sans annuler la mise initiale.
            try ProofOfLuck(msg.sender).play(10) returns (uint256 gameId) {
                revert UnexpectedNestedGame(gameId);
            } catch (bytes memory reason) {
                emit NestedPlayRejected(reason);
            }
        }
    }
}
