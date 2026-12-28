-- Supports reuse of a recent public follower count by platform and handle.
-- The row owner is deliberately not part of this lookup: only followers and
-- collected_at are copied by the application; no user/profile data is exposed.
CREATE INDEX social_accounts_metric_cache_idx
  ON social_accounts(platform, handle, status, collected_at DESC);
