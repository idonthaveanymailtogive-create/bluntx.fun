abstract contract UUPSUpgradeable {
    function upgradeToAndCall(address next, bytes memory data) public {
        _authorizeUpgrade(next);
    }
    function _authorizeUpgrade(address next) internal virtual {}
}
contract ProxyToken is UUPSUpgradeable {
    function _authorizeUpgrade(address) internal override {}
}
