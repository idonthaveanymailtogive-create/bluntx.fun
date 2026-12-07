contract Read {
    uint256 public feeBps;
    function fee() external view returns (uint256) {
        return feeBps;
    }
}
