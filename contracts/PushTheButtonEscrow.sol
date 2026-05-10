// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transferFrom(address from, address to, uint256 value) external returns (bool);
    function transfer(address to, uint256 value) external returns (bool);
}

contract PushTheButtonEscrow {
    IERC20 public immutable usdc;
    address public owner;
    address public treasuryWallet;

    event Deposited(address indexed player, uint256 amount);
    event Withdrawn(address indexed player, uint256 amount);
    event TreasuryWalletUpdated(address indexed treasuryWallet);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    modifier onlyOwner() {
        require(msg.sender == owner, "NOT_OWNER");
        _;
    }

    constructor(address usdcAddress, address treasuryWalletAddress) {
        require(usdcAddress != address(0), "INVALID_USDC");
        require(treasuryWalletAddress != address(0), "INVALID_TREASURY");
        usdc = IERC20(usdcAddress);
        owner = msg.sender;
        treasuryWallet = treasuryWalletAddress;
    }

    function deposit(uint256 amount) external {
        require(amount > 0, "INVALID_AMOUNT");
        require(usdc.transferFrom(msg.sender, address(this), amount), "TRANSFER_FAILED");
        emit Deposited(msg.sender, amount);
    }

    function withdrawTo(address player, uint256 amount) external onlyOwner {
        require(player != address(0), "INVALID_PLAYER");
        require(amount > 0, "INVALID_AMOUNT");
        require(usdc.transfer(player, amount), "TRANSFER_FAILED");
        emit Withdrawn(player, amount);
    }

    function sweepTreasury(uint256 amount) external onlyOwner {
        require(treasuryWallet != address(0), "INVALID_TREASURY");
        require(usdc.transfer(treasuryWallet, amount), "TRANSFER_FAILED");
    }

    function setTreasuryWallet(address treasuryWalletAddress) external onlyOwner {
        require(treasuryWalletAddress != address(0), "INVALID_TREASURY");
        treasuryWallet = treasuryWalletAddress;
        emit TreasuryWalletUpdated(treasuryWalletAddress);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "INVALID_OWNER");
        address previousOwner = owner;
        owner = newOwner;
        emit OwnershipTransferred(previousOwner, newOwner);
    }
}
