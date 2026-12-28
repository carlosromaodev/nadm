ALTER TABLE social_accounts ADD COLUMN user_id uuid REFERENCES users(id);
UPDATE social_accounts s SET user_id = p.user_id FROM profiles p WHERE p.id = s.profile_id;
ALTER TABLE social_accounts ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE social_accounts ALTER COLUMN profile_id DROP NOT NULL;
CREATE UNIQUE INDEX social_accounts_user_id_platform_key ON social_accounts(user_id, platform);

CREATE TABLE phone_registrations (
  id uuid PRIMARY KEY,
  phone text NOT NULL,
  ip_hash text NOT NULL,
  code_hash text NOT NULL,
  provider text NOT NULL CHECK (provider IN ('fake', 'ombala')),
  status text NOT NULL CHECK (status IN ('PENDING', 'SENT', 'FAILED', 'USED', 'SUPERSEDED')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at timestamptz(3) NOT NULL,
  created_at timestamptz(3) NOT NULL,
  CHECK (phone ~ '^\+2449[0-9]{8}$')
);
CREATE INDEX phone_registrations_phone_created_at_idx ON phone_registrations(phone, created_at);
CREATE INDEX phone_registrations_ip_hash_created_at_idx ON phone_registrations(ip_hash, created_at);
GRANT SELECT, INSERT, UPDATE ON phone_registrations TO nadm_app;
