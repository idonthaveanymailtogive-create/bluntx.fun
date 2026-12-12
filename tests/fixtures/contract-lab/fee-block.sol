contract Tax {
    address public owner;
    uint256 public feeBps;
    mapping(address => bool) public isBlocked;
    modifier onlyOwner() {
        require(msg.sender == owner);
        _;
    }
    function setFee(uint256 nextFee) external onlyOwner {
        feeBps = nextFee;
    }
    function setBlocked(address account, bool blocked) external onlyOwner {
        isBlocked[account] = blocked;
    }
}
