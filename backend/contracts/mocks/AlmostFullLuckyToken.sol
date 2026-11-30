// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {LuckyToken} from "../LuckyToken.sol";

/// @notice Fixture locale avec une seule réclamation possible avant le plafond.
contract AlmostFullLuckyToken is LuckyToken {
    constructor(address reserveHolder) LuckyToken(reserveHolder) {
        require(block.chainid == 31337);
        _mint(reserveHolder, cap() - totalSupply() - DAILY_AMOUNT);
    }
}
