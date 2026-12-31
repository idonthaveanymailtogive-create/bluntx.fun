# BluntX Wallet Shield

Readable source for the Wallet Shield extension. Load this folder unpacked in Chrome, or use the zip next to it in the repository root.

Wallet Shield explains EVM signing requests when it can read them:

- token approval (`approve`), and flags an unlimited amount
- `setApprovalForAll` (approve-all for NFTs)
- `increaseAllowance`
- transfer
- `Permit` and `Permit2` signatures

Anything else shows: `BluntX cannot read this request`.

It never blocks, changes, or delays a wallet request. Every wrap is in try/catch and always calls the original request. Popup text uses `textContent` only. Request details stay on the device. No network calls.
