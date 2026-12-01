// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ProofOfLuckV2} from "../ProofOfLuckV2.sol";
import {IVrfCoordinatorV2Plus} from "../IVrfCoordinatorV2Plus.sol";

/// @notice Déploiement Hardhat avec réserve et soldes de test préétablis.
contract ProofOfLuckV2Fixture is ProofOfLuckV2 {
    constructor(IVrfCoordinatorV2Plus vrf, bytes32 gasLane, address[] memory players, uint256 reserve)
        ProofOfLuckV2(vrf, gasLane, 1)
    {
        require(block.chainid == 31337);
        for (uint256 i = 0; i < players.length; ++i) {
            _transfer(address(this), players[i], 1000 ether);
        }
        _transfer(address(this), msg.sender, balanceOf(address(this)) - reserve);
    }
}
