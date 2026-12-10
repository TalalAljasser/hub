-- Each user's own Claude API key (aikeys.ts), encrypted with the secret AI_KEY_SECRET.
-- Everyone's AI runs on their own key; the owner's on the server's (ANTHROPIC_API_KEY).
CREATE TABLE ai_keys (
  uid TEXT PRIMARY KEY,
  sealed TEXT NOT NULL,
  -- The key's last four characters, to show in Settings.
  hint TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
