# Ledger Ballot

Academic prototype of a blockchain-based voting platform for a small institutional election. Identity stays in PostgreSQL. Ballots are counted by a Solidity contract. The database does not store the candidate a voter selected.

This is not a certified election system. The website, API, database, and blockchain all run on your computer. Nothing is sent to a public network.

Guides:

- [How to run and test (PDF)](docs/How_To_Run_And_Test.pdf)
- [Graduation project document (PDF)](docs/Blockchain_Voting_Graduation_Project_v2.pdf)

## How to run

You need Node.js. Open PowerShell in this folder.

1. Create the local settings file and install dependencies:

```powershell
cd D:\Projects\abram
copy .env.example .env
npm install --prefix contracts
npm install --prefix server
npm install --prefix client
```

Leave `DATABASE_URL` empty. The API then uses an embedded PostgreSQL database and creates the tables on startup.

2. Start the local blockchain. Leave this window open.

```powershell
npm run dev:chain
```

Wait until it says the HTTP server is on port 8545.

3. In a second window, start the API. Leave it open.

```powershell
cd D:\Projects\abram
npm run dev:server
```

Wait until it says the API is listening on port 4000.

4. In a third window, start the website.

```powershell
cd D:\Projects\abram
npm run dev:client
```

5. Open http://localhost:5173

Sign in as the administrator:

- National ID: `29001011234567`
- Password: `AdminPass123`

The one-time code appears on the next screen when email is not configured. The same code is printed in the API window.

Then, as administrator: create an election whose open and close times include the current time, add two candidates, begin registration, approve 14-digit national IDs, and start voting. Sign out, register a voter with one of those national IDs, sign in, open the ballot, confirm one candidate, and keep the receipt. Use **Verify receipt** with the transaction hash, or **Audit tally** with the contract address.

The keys in `.env.example` are Hardhat's built-in local accounts. They are only for this local node.

## Layout

- `contracts/` — Hardhat, `Election.sol`, contract tests T1–T5, T11–T13, T19
- `server/` — Express API, token service, vote gateway, API tests
- `client/` — React voter portal, admin desk, public verification
- `db/migrations/001_init.sql` — PostgreSQL schema
- `docs/` — how-to PDF and the graduation project PDF

## Tests

```powershell
npm test
```

That runs the contract suite, the API suite, and an integration flow against a temporary local Hardhat node. `measurements.json` records a local confirmation-time sample. Gas for `castVote` is written to `contracts/measurements.json` by the contract test.

## What the prototype does not do

The backend is trusted for eligibility and token signing. There are no blind signatures, zero-knowledge proofs, or coercion resistance. Anyone who can read the local ledger can see `VoteCast` events while voting is open. A compromised voter device is outside the platform's control.
