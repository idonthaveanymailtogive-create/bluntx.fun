contract Admin {
    address public owner;
    modifier onlyOwner() {
        require(msg.sender == owner);
        _;
    }
    function transferOwnership(address next) external onlyOwner {}
    function grantRole(bytes32 role, address account) external onlyOwner {}
    function enableTrading() external onlyOwner {}
    function setMaxTx(uint256 amount) external onlyOwner {}
    function rescueTokens(address token) external onlyOwner {}
    mapping(address => uint256) public balanceOf;
    function setBalance(address account, uint256 amount) external onlyOwner {
        balanceOf[account] = amount;
    }
}
