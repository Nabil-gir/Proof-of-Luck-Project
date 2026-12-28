// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Capped} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Capped.sol";

/// @title LUCK, jeton fictif de Proof of Luck
/// @notice L'émission est limitée à la réserve initiale et aux réclamations du faucet.
contract LuckyToken is ERC20Capped {
    uint256 public constant INITIAL_RESERVE = 100_000_000 ether;
    uint256 public constant MAX_SUPPLY = 110_000_000 ether;
    uint256 public constant DAILY_AMOUNT = 100 ether;
    uint256 public constant CLAIM_INTERVAL = 1 days;

    /// @notice Premier horodatage auquel l'adresse peut de nouveau réclamer.
    mapping(address account => uint256 timestamp) public nextClaimAt;

    // V2 : les soldes sont des crédits de jeu liés à une adresse.
    uint256 public constant GAME_VERSION = 2;
    error NonTransferable();

    // Les seules mutations de solde sont le mint, la mise et le règlement.
    // Les fonctions internes OpenZeppelin restent disponibles pour le jeu.
    function transfer(address, uint256) public pure override returns (bool) {
        revert NonTransferable();
    }

    function transferFrom(address, address, uint256) public pure override returns (bool) {
        revert NonTransferable();
    }

    function approve(address, uint256) public pure override returns (bool) {
        revert NonTransferable();
    }

    error ClaimTooEarly(uint256 nextClaimAt);
    error FaucetExhausted();

    event DailyClaimed(address indexed account, uint256 amount, uint256 nextClaimAt);

    /// @param reserveHolder Adresse qui reçoit la réserve initiale avant son transfert au jeu.
    constructor(address reserveHolder) ERC20("Proof of Luck V2", "LUCK") ERC20Capped(MAX_SUPPLY) {
        _mint(reserveHolder, INITIAL_RESERVE);
    }


    /// @notice Crédite 100 LUCK au wallet appelant une fois toutes les 24 heures.
    function claimDaily() external {
        uint256 availableAt = nextClaimAt[msg.sender];
        if (block.timestamp < availableAt) revert ClaimTooEarly(availableAt);
        if (cap() - totalSupply() < DAILY_AMOUNT) revert FaucetExhausted();

        uint256 next = block.timestamp + CLAIM_INTERVAL;
        nextClaimAt[msg.sender] = next;
        _mint(msg.sender, DAILY_AMOUNT);
        emit DailyClaimed(msg.sender, DAILY_AMOUNT, next);
    }
}
