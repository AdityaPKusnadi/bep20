// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title TokenDistributor
 * @notice Distributes BEP-20 tokens via two mechanisms:
 *   Option 1 – Send BNB, receive tokens at a fixed rate.
 *   Option 2 – Call claimTokens(), receive a fixed token amount and pay a small fee.
 *
 * @dev Every configuration value is immutable (set once in the constructor).
 *      There is NO owner role, NO admin function, NO pause, NO withdraw,
 *      and NO upgrade path. The contract is fully autonomous after deployment.
 *      BNB from purchases and claim fees is forwarded to adminWallet in the
 *      same transaction – the contract never holds BNB.
 */
contract TokenDistributor is ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ───────────────────── Immutable Config ─────────────────────

    /// @notice The BEP-20 token distributed by this contract.
    IERC20 public immutable token;

    /// @notice Wallet that receives BNB from purchases and claim fees.
    address payable public immutable adminWallet;

    /// @notice Option 1: number of token-units sent per 1 BNB (18-decimal scale).
    ///         Example: if your token has 18 decimals and you want 1 000 tokens
    ///         per BNB, pass 1000 * 10**18 = 1_000_000_000_000_000_000_000.
    uint256 public immutable tokensPerBNB;

    /// @notice Option 2: fixed token-units sent per claim.
    uint256 public immutable claimAmount;

    /// @notice Option 2: BNB fee (in wei) charged per claim.
    uint256 public immutable claimFee;

    /// @notice Option 2: minimum seconds between claims for a single address.
    uint256 public immutable claimCooldown;

    // ───────────────────── State ─────────────────────────────────

    /// @notice Tracks the last claim timestamp for each address (Option 2).
    mapping(address => uint256) public lastClaimTime;

    // ───────────────────── Events ────────────────────────────────

    event TokensPurchased(
        address indexed buyer,
        uint256 bnbSpent,
        uint256 tokensReceived
    );

    event TokensClaimed(
        address indexed claimer,
        uint256 tokensReceived,
        uint256 feePaid
    );

    // ───────────────────── Constructor ───────────────────────────

    /**
     * @param _token         Address of the BEP-20 token to distribute.
     * @param _adminWallet   Wallet that receives all BNB (sales + fees).
     * @param _tokensPerBNB  Tokens per 1 BNB (in token's smallest unit).
     * @param _claimAmount   Fixed tokens per claim (in token's smallest unit).
     * @param _claimFee      Fee in wei charged per claim (sent to admin).
     * @param _claimCooldown Seconds a user must wait between claims (0 = none).
     */
    constructor(
        address _token,
        address payable _adminWallet,
        uint256 _tokensPerBNB,
        uint256 _claimAmount,
        uint256 _claimFee,
        uint256 _claimCooldown
    ) {
        require(_token != address(0), "Invalid token address");
        require(_adminWallet != address(0), "Invalid admin wallet");
        require(_tokensPerBNB > 0, "Rate must be > 0");
        require(_claimAmount > 0, "Claim amount must be > 0");

        token = IERC20(_token);
        adminWallet = _adminWallet;
        tokensPerBNB = _tokensPerBNB;
        claimAmount = _claimAmount;
        claimFee = _claimFee;
        claimCooldown = _claimCooldown;
    }

    // ───────────────────── Option 1: Buy with BNB ───────────────

    /**
     * @notice Fallback: send BNB directly to this address to buy tokens.
     */
    receive() external payable nonReentrant {
        _buyTokens();
    }

    /**
     * @notice Buy tokens by sending BNB.
     */
    function buyTokens() external payable nonReentrant {
        _buyTokens();
    }

    // ───────────────────── Option 2: Claim + Fee ────────────────

    /**
     * @notice Claim a fixed amount of tokens. Must send at least `claimFee`
     *         in BNB. Excess BNB is refunded. Fee is forwarded to adminWallet.
     */
    function claimTokens() external payable nonReentrant {
        // ── Checks
        require(msg.value >= claimFee, "Insufficient fee");
        require(
            block.timestamp >= lastClaimTime[msg.sender] + claimCooldown,
            "Cooldown active"
        );
        uint256 contractBalance = token.balanceOf(address(this));
        require(contractBalance >= claimAmount, "Insufficient token balance");

        // ── Effects
        lastClaimTime[msg.sender] = block.timestamp;

        // ── Interactions
        // Forward fee to admin
        if (claimFee > 0) {
            (bool feeSent, ) = adminWallet.call{value: claimFee}("");
            require(feeSent, "Fee transfer failed");
        }

        // Refund any excess BNB
        uint256 excess = msg.value - claimFee;
        if (excess > 0) {
            (bool refunded, ) = payable(msg.sender).call{value: excess}("");
            require(refunded, "Refund failed");
        }

        // Send tokens
        token.safeTransfer(msg.sender, claimAmount);

        emit TokensClaimed(msg.sender, claimAmount, claimFee);
    }

    // ───────────────────── Internal ─────────────────────────────

    function _buyTokens() internal {
        require(msg.value > 0, "Send BNB to buy tokens");

        uint256 tokenAmount = (msg.value * tokensPerBNB) / 1 ether;
        require(tokenAmount > 0, "BNB amount too small");

        uint256 contractBalance = token.balanceOf(address(this));
        require(contractBalance >= tokenAmount, "Insufficient token balance");

        // Forward BNB to admin (contract never holds BNB)
        (bool sent, ) = adminWallet.call{value: msg.value}("");
        require(sent, "BNB transfer failed");

        // Send tokens to buyer
        token.safeTransfer(msg.sender, tokenAmount);

        emit TokensPurchased(msg.sender, msg.value, tokenAmount);
    }

    // ───────────────────── View Helpers ──────────────────────────

    /// @notice Tokens remaining in this contract.
    function getContractTokenBalance() external view returns (uint256) {
        return token.balanceOf(address(this));
    }

    /// @notice Whether `_user` can claim right now.
    function canClaim(address _user) external view returns (bool) {
        return block.timestamp >= lastClaimTime[_user] + claimCooldown;
    }

    /// @notice Seconds remaining until `_user` can claim again (0 = ready).
    function secondsUntilNextClaim(address _user) external view returns (uint256) {
        uint256 nextAllowed = lastClaimTime[_user] + claimCooldown;
        if (block.timestamp >= nextAllowed) return 0;
        return nextAllowed - block.timestamp;
    }
}
