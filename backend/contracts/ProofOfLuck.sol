// SPDX-License-Identifier: MIT

pragma solidity 0.8.39;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IVrfCoordinatorV2Plus} from "./IVrfCoordinatorV2Plus.sol";
import {LuckyToken} from "./LuckyToken.sol";




/// @title Proof of Luck — mise directe
/// @notice Le jeton LUCK, la réserve et le règlement partagent le même registre ERC-20.
/// @dev Le solde de la réserve couvre la somme des gains maximaux des parties en attente.
contract ProofOfLuck is LuckyToken, ReentrancyGuard {
    uint256 public constant MAX_PENDING = 10;
    uint256 public constant MAX_MULTIPLIER = 36;
    uint16 public constant REQUEST_CONFIRMATIONS = 3;
    uint32 public constant CALLBACK_GAS_LIMIT = 400_000;

    bytes4 private constant VRF_EXTRA_ARGS_V1 = bytes4(keccak256("VRF ExtraArgsV1"));

    IVrfCoordinatorV2Plus public immutable coordinator;
    bytes32 public immutable keyHash;
    uint256 public immutable subscriptionId;
    uint256 public immutable deploymentBlock;

    struct Game {
        address player;
        uint16 stakeLuck;
        uint16 multiplierTenths; // Zéro tant que le tirage est attendu.
        uint256 requestId;
    }

    uint256 public lastGameId;
    uint256 public pendingGames;
    uint256 public reservedMaxPayouts;
    mapping(uint256 gameId => Game game) private _games;
    mapping(uint256 requestId => uint256 gameId) public gameByRequest;
    mapping(address player => uint256 gameId) public lastGameOf;

    error InvalidConfiguration();
    error InvalidStake(uint16 stakeLuck);
    error GameAlreadyPending(uint256 gameId);
    error PendingLimitReached();
    error InsufficientReserve(uint256 balance, uint256 obligations);
    error InvalidRequestId();
    error DuplicateRequest(uint256 requestId);
    error OnlyCoordinatorCanFulfill(address caller, address expected);

    event GameRequested(uint256 indexed gameId, address indexed player, uint256 indexed requestId, uint16 stakeLuck);
    event GameSettled(
        uint256 indexed gameId, address indexed player, uint256 indexed requestId, uint16 multiplierTenths, uint256 payout
    );

    /// @param vrf Coordinateur VRF v2.5 autorisé à livrer les réponses.
    /// @param gasLane Hash de la clé VRF fourni par Chainlink sur ce réseau.
    /// @param subId Abonnement à débiter en ETH natif de test.
    constructor(IVrfCoordinatorV2Plus vrf, bytes32 gasLane, uint256 subId) LuckyToken(address(this)) {
        if (
            (block.chainid != 11155111 && block.chainid != 31337) ||
            address(vrf).code.length == 0 || gasLane == bytes32(0) || subId == 0
        ) revert InvalidConfiguration();
        coordinator = vrf;
        keyHash = gasLane;
        subscriptionId = subId;
        deploymentBlock = block.number;
    }




    /// @notice Montants de mise immuables, exprimés en LUCK entiers.
    function stakeOptions() public pure returns (uint16[13] memory) {
        return [uint16(10), 20, 30, 50, 75, 100, 150, 200, 300, 400, 500, 700, 1000];
    }




    /// @notice Renvoie les paramètres de la partie et son gain exact en unités ERC-20.
    function games(uint256 gameId)
        external view returns (address player, uint16 stakeLuck, uint16 multiplierTenths, uint256 requestId, uint256 payout)
    {
        Game storage game = _games[gameId];
        return (game.player, game.stakeLuck, game.multiplierTenths, game.requestId, _payout(game.stakeLuck, game.multiplierTenths));
    }




    /// @notice Prélève la mise du signataire et démarre un tirage individuel.
    /// @dev Une requête VRF rejetée annule aussi le débit et la réservation.
    /// @param stakeLuck Montant en LUCK entiers, choisi parmi les montants autorisés.
    function play(uint16 stakeLuck) external nonReentrant returns (uint256 gameId) {
        if (!_isAllowedStake(stakeLuck)) revert InvalidStake(stakeLuck);

        uint256 previous = lastGameOf[msg.sender];
        if (previous != 0 && _games[previous].multiplierTenths == 0) revert GameAlreadyPending(previous);
        if (pendingGames >= MAX_PENDING) revert PendingLimitReached();

        uint256 amount = uint256(stakeLuck) * 1 ether;
        _transfer(msg.sender, address(this), amount);
        uint256 obligations = reservedMaxPayouts + amount * MAX_MULTIPLIER;
        uint256 balance = balanceOf(address(this));
        if (balance < obligations) revert InsufficientReserve(balance, obligations);

        reservedMaxPayouts = obligations;
        ++pendingGames;
        gameId = ++lastGameId;
        lastGameOf[msg.sender] = gameId;

        uint256 requestId = coordinator.requestRandomWords(
            IVrfCoordinatorV2Plus.RandomWordsRequest({
                keyHash: keyHash,
                subId: subscriptionId,
                requestConfirmations: REQUEST_CONFIRMATIONS,
                callbackGasLimit: CALLBACK_GAS_LIMIT,
                numWords: 1,
                extraArgs: abi.encodeWithSelector(VRF_EXTRA_ARGS_V1, true)
            })
        );
        if (requestId == 0) revert InvalidRequestId();
        if (gameByRequest[requestId] != 0) revert DuplicateRequest(requestId);
        _games[gameId] = Game(msg.sender, stakeLuck, 0, requestId);
        gameByRequest[requestId] = gameId;
        emit GameRequested(gameId, msg.sender, requestId, stakeLuck);
    }





    /// @notice Règle la partie et verse le gain au solde ERC-20 du joueur en une opération.
    /// @dev Le coordinateur est immuable. Le paiement utilise uniquement le registre interne.
    function rawFulfillRandomWords(uint256 requestId, uint256[] calldata randomWords) external {
        if (msg.sender != address(coordinator)) revert OnlyCoordinatorCanFulfill(msg.sender, address(coordinator));
        uint256 gameId = gameByRequest[requestId];
        if (gameId == 0 || randomWords.length != 1) return;

        Game storage game = _games[gameId];
        if (game.multiplierTenths != 0) return;

        uint16 multiplier = multiplierFromWord(randomWords[0]);
        uint256 amount = uint256(game.stakeLuck) * 1 ether;
        uint256 payout = _payout(game.stakeLuck, multiplier);

        game.multiplierTenths = multiplier;
        --pendingGames;
        reservedMaxPayouts -= amount * MAX_MULTIPLIER;
        _transfer(address(this), game.player, payout);
        emit GameSettled(gameId, game.player, requestId, multiplier, payout);
    }





    /// @notice Renvoie le multiplicateur en dixièmes, à partir du mot VRF.
    /// @dev Le modulo donne à chaque case un écart absolu inférieur à 1 / 2**256.
    function multiplierFromWord(uint256 word) public pure returns (uint16) {
        uint256 bucket = word % 10_000;
        if (bucket < 4_000) return 4;
        if (bucket < 6_500) return 7;
        if (bucket < 8_000) return 10;
        if (bucket < 9_000) return 15;
        if (bucket < 9_500) return 20;
        if (bucket < 9_800) return 30;
        if (bucket < 9_950) return 50;
        if (bucket < 9_990) return 100;
        return 360;
    }

    function _isAllowedStake(uint16 stakeLuck) private pure returns (bool) {
        uint16[13] memory options = stakeOptions();
        for (uint256 i = 0; i < options.length; ++i) {
            if (options[i] == stakeLuck) return true;
        }
        return false;
    }

    function _payout(uint16 stakeLuck, uint16 multiplierTenths) private pure returns (uint256) {
        return uint256(stakeLuck) * 1 ether * multiplierTenths / 10;
    }
}
