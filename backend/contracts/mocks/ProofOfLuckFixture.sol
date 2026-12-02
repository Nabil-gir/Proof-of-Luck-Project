// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ProofOfLuck} from "../ProofOfLuck.sol";
import {IVrfCoordinatorV2Plus} from "../IVrfCoordinatorV2Plus.sol";

/// @notice Déploiement Hardhat avec réserve et soldes de test préétablis.
contract ProofOfLuckFixture is ProofOfLuck {
    constructor(IVrfCoordinatorV2Plus vrf, bytes32 gasLane, address[] memory players, uint256 reserve)
        ProofOfLuck(vrf, gasLane, 1)
    {
        require(block.chainid == 31337);
        for (uint256 i = 0; i < players.length; ++i) {
            _transfer(address(this), players[i], 1000 ether);
        }
        _transfer(address(this), msg.sender, balanceOf(address(this)) - reserve);
    }
}
