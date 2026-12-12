contract Multi {
    function mint(
        address to,
        uint256 amount
    ) public onlyOwner {
        _mint(to, amount);
    }
    function _mint(address, uint256) internal {}
    modifier onlyOwner() { _; }
}
