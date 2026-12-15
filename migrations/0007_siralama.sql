-- Leaderboards. A player is listed only after saying yes, once, for every
-- game: NULL means never asked, 0 no, 1 yes. The time of the answer is kept
-- with it, as the record of that consent; changing it in the profile moves
-- it on.
ALTER TABLE users ADD COLUMN leaderboard INTEGER;
ALTER TABLE users ADD COLUMN leaderboard_at INTEGER;

-- A day's board reads one puzzle; an endless board one game's last week.
CREATE INDEX plays_by_puzzle ON plays(game, puzzle);
CREATE INDEX plays_by_finish ON plays(game, finished_at);
CREATE INDEX harfiyen_results_by_end ON harfiyen_results(ended_at);
