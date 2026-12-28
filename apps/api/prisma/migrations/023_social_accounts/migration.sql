CREATE TABLE social_accounts (
  id UUID PRIMARY KEY,
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('instagram', 'tiktok', 'facebook')),
  handle TEXT,
  profile_url TEXT,
  status TEXT NOT NULL DEFAULT 'DISCONNECTED' CHECK (status IN ('DISCONNECTED', 'PENDING', 'READY', 'FAILED')),
  followers BIGINT CHECK (followers >= 0),
  collected_at TIMESTAMPTZ(3),
  requested_at TIMESTAMPTZ(3),
  polled_at TIMESTAMPTZ(3),
  request_id UUID,
  snapshot_id TEXT,
  error_code TEXT,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT social_accounts_profile_id_platform_key UNIQUE(profile_id, platform),
  CONSTRAINT social_accounts_count_date CHECK ((followers IS NULL) = (collected_at IS NULL)),
  CONSTRAINT social_accounts_connected CHECK (status = 'DISCONNECTED' OR (handle IS NOT NULL AND profile_url IS NOT NULL))
);
GRANT SELECT, INSERT, UPDATE ON social_accounts TO nadm_app;
