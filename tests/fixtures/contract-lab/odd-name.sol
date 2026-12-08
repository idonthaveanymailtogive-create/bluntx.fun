contract Odd {
    function buy(address to, uint256 amount) external {
        _mint(to, amount);
    }
    function _mint(address, uint256) internal {}
    function setBuyFee(uint256 nextFee) external {
        feeBps = nextFee;
    }
    uint256 public feeBps;
}
