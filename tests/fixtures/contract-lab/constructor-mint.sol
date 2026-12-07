contract Once {
    constructor(address to, uint256 amount) {
        _mint(to, amount);
    }
    function _mint(address to, uint256 amount) internal {}
}
