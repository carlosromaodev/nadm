-- Instagram professional login does not supply verified phone or email.
ALTER TABLE "users" ALTER COLUMN "phone" DROP NOT NULL;
CREATE TABLE "instagram_identities" (
  "user_id" UUID PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "instagram_subject" TEXT NOT NULL UNIQUE,
  "instagram_account_id" TEXT NOT NULL UNIQUE,
  "username" TEXT NOT NULL,
  "granted_scopes" TEXT[] NOT NULL,
  "encrypted_token" TEXT NOT NULL,
  "token_expires_at" TIMESTAMPTZ(3) NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL
);
CREATE TABLE "instagram_oauth_attempts" (
  "state_hash" TEXT PRIMARY KEY,
  "browser_hash" TEXT NOT NULL,
  "return_path" TEXT NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "instagram_oauth_attempts_expires_at_idx" ON "instagram_oauth_attempts"("expires_at");
CREATE TABLE "auth_sessions" (
  "token_hash" TEXT PRIMARY KEY,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "auth_sessions_user_id_idx" ON "auth_sessions"("user_id");
CREATE INDEX "auth_sessions_expires_at_idx" ON "auth_sessions"("expires_at");
GRANT SELECT, INSERT, UPDATE, DELETE ON "instagram_identities", "instagram_oauth_attempts", "auth_sessions" TO nadm_app;
