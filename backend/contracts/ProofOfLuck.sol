// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IVrfCoordinatorV2Plus} from "./IVrfCoordinatorV2Plus.sol";

/// @title Proof of Luck
/// @notice Une mise de 10 LUCK déclenche une requête Chainlink VRF individuelle.
/// @dev Le solde couvre les crédits et 360 LUCK par partie en attente.
contract ProofOfLuck is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant STAKE = 10 ether;
    uint256 public constant MAX_PAYOUT = 360 ether;
    uint256 public constant MAX_PENDING = 10;
    uint16 public constant REQUEST_CONFIRMATIONS = 5;
    uint32 public constant CALLBACK_GAS_LIMIT = 400_000;

    bytes4 private constant VRF_EXTRA_ARGS_V1 = bytes4(keccak256("VRF ExtraArgsV1"));

    IERC20 public immutable luck;
    IVrfCoordinatorV2Plus public immutable coordinator;
    bytes32 public immutable keyHash;
    uint256 public immutable subscriptionId;

    struct Game {
        address player;
        uint16 payoutLuck; // Zéro tant que le tirage est attendu, en LUCK entiers.
        uint256 requestId;
    }

    uint256 public lastGameId;
    uint256 public pendingGames;
    uint256 public totalCredits;
    mapping(uint256 gameId => Game game) public games;
    mapping(uint256 requestId => uint256 gameId) public gameByRequest;
    mapping(address player => uint256 gameId) public lastGameOf;
    mapping(address player => uint256 amount) public credits;

    error InvalidConfiguration();
    error GameAlreadyPending(uint256 gameId);
    error PendingLimitReached();
    error InsufficientReserve(uint256 balance, uint256 obligations);
    error DuplicateRequest(uint256 requestId);
    error OnlyCoordinatorCanFulfill(address caller, address expected);
    error NoCredit();

    event GameRequested(uint256 indexed gameId, address indexed player, uint256 indexed requestId);
    event GameSettled(uint256 indexed gameId, address indexed player, uint256 indexed requestId, uint16 payoutLuck);
    event CreditWithdrawn(address indexed player, uint256 amount);

    /// @param token Contrat LuckyToken déployé avec la réserve initiale.
    /// @param vrf Coordinateur VRF v2.5 qui vérifiera et livrera les réponses.
    /// @param gasLane Hash de la clé VRF fourni par Chainlink sur ce réseau.
    /// @param subId Abonnement à débiter en ETH natif de test.
    constructor(IERC20 token, IVrfCoordinatorV2Plus vrf, bytes32 gasLane, uint256 subId) {
        if (address(token).code.length == 0 || address(vrf).code.length == 0 || gasLane == bytes32(0) || subId == 0) {
            revert InvalidConfiguration();
        }
        luck = token;
        coordinator = vrf;
        keyHash = gasLane;
        subscriptionId = subId;
    }

    /// @notice Montant réservé aux tirages dont le gain reste inconnu.
    function reservedMaxPayouts() public view returns (uint256) {
        return pendingGames * MAX_PAYOUT;
    }

    /// @notice Transfère la mise, réserve le gain maximal et inscrit une requête VRF.
    /// @dev L'échec d'une étape annule la mise, y compris le transfert et la réservation.
    function play() external nonReentrant returns (uint256 gameId) {
        uint256 previous = lastGameOf[msg.sender];
        if (previous != 0 && games[previous].payoutLuck == 0) revert GameAlreadyPending(previous);
        if (pendingGames >= MAX_PENDING) revert PendingLimitReached();

        luck.safeTransferFrom(msg.sender, address(this), STAKE);
        ++pendingGames;
        uint256 obligations = totalCredits + reservedMaxPayouts();
        uint256 balance = luck.balanceOf(address(this));
        if (balance < obligations) revert InsufficientReserve(balance, obligations);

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
        if (gameByRequest[requestId] != 0) revert DuplicateRequest(requestId);
        games[gameId] = Game(msg.sender, 0, requestId);
        gameByRequest[requestId] = gameId;
        emit GameRequested(gameId, msg.sender, requestId);
    }

    /// @notice Point d'entrée VRF v2.5. Le coordinateur fixé au déploiement est seul autorisé.
    /// @dev Une requête inconnue, déjà réglée ou sans un mot exact ne change aucun état.
    ///      Les écritures sont bornées et le règlement n'appelle aucun autre contrat.
    function rawFulfillRandomWords(uint256 requestId, uint256[] calldata randomWords) external {
        if (msg.sender != address(coordinator)) revert OnlyCoordinatorCanFulfill(msg.sender, address(coordinator));
        uint256 gameId = gameByRequest[requestId];
        if (gameId == 0 || randomWords.length != 1) return;

        Game storage game = games[gameId];
        if (game.payoutLuck != 0) return;

        uint16 payout = payoutFromWord(randomWords[0]);
        game.payoutLuck = payout;
        --pendingGames;
        uint256 amount = uint256(payout) * 1 ether;
        credits[game.player] += amount;
        totalCredits += amount;
        emit GameSettled(gameId, game.player, requestId, payout);
    }

    /// @notice Retire le crédit LUCK de l'appelant, y compris pendant une autre partie.
    function withdraw() external nonReentrant {
        uint256 amount = credits[msg.sender];
        if (amount == 0) revert NoCredit();

        credits[msg.sender] = 0;
        totalCredits -= amount;
        luck.safeTransfer(msg.sender, amount);
        emit CreditWithdrawn(msg.sender, amount);
    }

    /// @notice Applique les seuils fixes du barème à un mot VRF, en LUCK entiers.
    /// @dev Le modulo donne à chaque case un écart absolu inférieur à 1 / 2**256.
    function payoutFromWord(uint256 word) public pure returns (uint16) {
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
}
