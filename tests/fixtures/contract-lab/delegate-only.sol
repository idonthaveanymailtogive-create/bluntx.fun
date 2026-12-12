contract Forward {
    function poke(address target, bytes memory data) external {
        target.delegatecall(data);
    }
}
