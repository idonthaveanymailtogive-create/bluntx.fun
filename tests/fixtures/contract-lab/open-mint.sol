contract Open {
    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
    function _mint(address, uint256) internal {}
}
