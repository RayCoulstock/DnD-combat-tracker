ALTER TABLE users ADD COLUMN auth_version integer NOT NULL DEFAULT 0;

CREATE TABLE player_password_resets (
  membership_id uuid PRIMARY KEY REFERENCES memberships(id),
  account_id uuid NOT NULL REFERENCES users(id),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL
);
