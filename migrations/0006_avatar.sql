-- The picture a player picks for their account instead of the letter badge:
-- one of a fixed set (AVATARS in games/packages/account/src/protocol.ts),
-- by its id. NULL keeps the letter. Nothing is uploaded.
ALTER TABLE users ADD COLUMN avatar TEXT;
