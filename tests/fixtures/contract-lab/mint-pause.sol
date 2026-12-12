contract Gate {
    address public owner;
    modifier onlyOwner() {
        require(msg.sender == owner);
        _;
    }
    function mint(address to, uint256 amount) public onlyOwner {
        _mint(to, amount);
    }
    function _mint(address to, uint256 amount) internal {}
    function pause() public onlyOwner {
        _pause();
    }
    function _pause() internal {}
}
