-- Schema from the graduation design (Table 24), plus otp_codes for FR-02.
-- national_id_hash is an HMAC, not the raw national ID.
-- No table stores a candidate selection, a voting token id, or a voter's ballot hash.
-- audit_logs.tx_hash is for administrator chain actions only (deploy, phase change).
-- VARCHAR is used instead of CHAR so Ethereum addresses are not space-padded.

CREATE TABLE IF NOT EXISTS users (
  user_id UUID PRIMARY KEY,
  national_id_hash VARCHAR(64) NOT NULL UNIQUE,
  full_name VARCHAR(200) NOT NULL,
  email VARCHAR(320) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('voter', 'admin')),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS elections (
  election_id UUID PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('Created', 'Registration', 'Voting', 'Closed', 'Tallied')),
  contract_address VARCHAR(42),
  chain_election_id VARCHAR(66) NOT NULL,
  voter_list_locked BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID NOT NULL REFERENCES users(user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS candidates (
  candidate_id UUID PRIMARY KEY,
  election_id UUID NOT NULL REFERENCES elections(election_id),
  name VARCHAR(200) NOT NULL,
  manifesto TEXT NOT NULL DEFAULT '',
  chain_index INTEGER NOT NULL,
  UNIQUE (election_id, chain_index)
);

-- national_id_hash lets an administrator approve a voter before that person registers.
-- user_id is filled in at import time when the account already exists, or at registration.
-- has_voted means a token was issued, not that the ballot was confirmed.
-- token_issued_at is truncated to the hour by the application.

CREATE TABLE IF NOT EXISTS voter_eligibility (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(user_id),
  election_id UUID NOT NULL REFERENCES elections(election_id),
  national_id_hash VARCHAR(64) NOT NULL,
  approved BOOLEAN NOT NULL DEFAULT TRUE,
  has_voted BOOLEAN NOT NULL DEFAULT FALSE,
  token_issued_at TIMESTAMPTZ,
  UNIQUE (election_id, national_id_hash)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  log_id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(user_id),
  action VARCHAR(80) NOT NULL,
  tx_hash VARCHAR(66),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS otp_codes (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(user_id),
  code_hash VARCHAR(64) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_eligibility_user ON voter_eligibility(user_id);
CREATE INDEX IF NOT EXISTS idx_candidates_election ON candidates(election_id);
CREATE INDEX IF NOT EXISTS idx_otp_user ON otp_codes(user_id);
