# Chapter 5 evidence

Recorded from this machine on 13 December 2026. These are measured results, not targets.

## Contract tests

Hardhat in-process network, Solidity 0.8.28, Cancun. All 11 contract tests passed, covering T1, T2, T3, T4, T5, T11, T12, T13, and T19, plus the closed-tally getter and the two-candidate rule.

`castVote` gas used on that run: **82,870**.

## API tests

Embedded PostgreSQL (PGlite) and an in-memory chain that checks the same token signature as the contract. 15 tests passed, covering T2, T3, T4, T6, T7, T8, T11, T12, T13, T14, T15, T16, T17, T18, and T20.

## Integration on a Hardhat node

Three voters, one election, local JSON-RPC at port 18545.

- Confirmation time for three parallel ballots: **280 ms** (one confirmation).
- Sample receipt: transaction `0xe78fb8c72121c9498ee371149818f1dfd0194020c48e440df5871d3d7386fee7`, block 6.
- Tally: Amina 2, Youssef 1. The event count matched the official tally.
- A reverted submission (unknown candidate) did not consume the token; the same token then succeeded.
- The voter transaction hash was not written to `audit_logs`.

## Browser walkthrough

A local Hardhat node, the API, and the Vite client were used together. An administrator created Student Union 2026, added two candidates, approved one voter, and opened voting. That voter cast a ballot for candidate index 0. The receipt was transaction `0xfe234b20ce9cf55ecb9a7b5f4a2f336771e8db46c9ea05c6b8c79b4a4cf41cab` in block 6. The public verify page matched it to a VoteCast record. The audit page counted 1 event for Amina Nabil and 0 for Youssef Adel, and did not show an official tally while voting was still open.

The prototype runs only on the local Hardhat node, the local API, and the local database. There is no public-network deployment.

## Limits to state in the demo

The backend is trusted for eligibility and token signing. The prototype has no blind signatures, zero-knowledge proofs, or coercion resistance. Anyone who can read the local ledger can see VoteCast events while voting is open. The platform cannot protect a compromised voter device.
