-- harfiyen online for three or four: how many played each game and the
-- place this account took (two-player games keep the defaults: 2, no place),
-- and every seat of a game of three or four, so that a player's history can
-- show the whole table.
ALTER TABLE harfiyen_results ADD COLUMN players INTEGER NOT NULL DEFAULT 2;
ALTER TABLE harfiyen_results ADD COLUMN place INTEGER;

CREATE TABLE harfiyen_result_seats (
  code TEXT NOT NULL,
  game_no INTEGER NOT NULL,
  seat INTEGER NOT NULL,
  -- The seat's account, and its name when it left or the game ended; both
  -- cleared when that account is deleted. Null for a seat held by no account.
  user_id TEXT,
  name TEXT,
  score INTEGER NOT NULL,
  -- From 1; a tie shares it, whoever left comes after everyone who stayed.
  place INTEGER NOT NULL,
  PRIMARY KEY (code, game_no, seat)
);
CREATE INDEX harfiyen_result_seats_by_user ON harfiyen_result_seats(user_id);
