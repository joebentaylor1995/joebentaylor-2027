// High Scores — rules
// ------------
// NOTE • What the 404 game's boards accept. The game runs in the player's browser, so a determined cheat can
// always send a made-up score: these rules keep out the impossible ones, and tickets (./ticket) make every
// score cost a run's worth of real time.

// Types
// ------------
export interface Row {
	// Public id of the player, so the game can point out their own row
	id: string;
	name: string;
	// Points for the main run and Horde, hundredths of a second for a daily run
	value: number;
}

export interface Submission {
	name: string;
	player: string;
	ticket: string;
	value: number;
	// How long the run lasted, by the game's own clock
	seconds: number;
}

// Constants
// ------------
// The two all-time boards. Every daily run also has one, named by its date (UTC): '2026-12-29'
const ALL_TIME_BOARDS = ['run', 'horde'];
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

// NOTE • Far above real play: a good run scores about 2,000 points a second, and ends with up to 15,000 more
const MAX_POINTS_PER_SECOND = 10_000;
const FINISH_BONUS = 20_000;
export const MAX_VALUE = 9_999_999;
const MIN_RUN_SECONDS = 5;
// The daily road can't be driven faster than this, even on boost the whole way
const MIN_DAY_SECONDS = 60;
const HUNDREDTHS = 100;

const PLAYER_PATTERN = /^[a-z0-9-]{16,64}$/i;

// Exports
// ------------
export const isDay = (board: string) => DAY_PATTERN.test(board);

const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);

// Yesterday's board stays open, for a run that crosses midnight
export const isOpenBoard = (board: string, now = Date.now()) =>
	ALL_TIME_BOARDS.includes(board) || board === dayOf(now) || board === dayOf(now - DAY_MS);

// Points: more is better. Times: less is better
export const isBetter = (board: string, value: number, other: number) => (isDay(board) ? value < other : value > other);

const isWholeNumber = (value: unknown): value is number =>
	typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_VALUE;

// Narrows a request body to a submission this board could really have produced, or null
export const readSubmission = (board: string, body: unknown): Submission | null => {
	if (!body || typeof body !== 'object') return null;
	const { name, player, ticket, value, seconds } = body as Record<string, unknown>;

	if (typeof name !== 'string' || typeof player !== 'string' || typeof ticket !== 'string') return null;
	if (!PLAYER_PATTERN.test(player) || !isWholeNumber(value)) return null;
	if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;

	const isPossible = isDay(board)
		? value >= MIN_DAY_SECONDS * HUNDREDTHS && Math.abs(value / HUNDREDTHS - seconds) < 1
		: seconds >= MIN_RUN_SECONDS && value <= seconds * MAX_POINTS_PER_SECOND + FINISH_BONUS;
	return isPossible ? { name, player, ticket, value, seconds } : null;
};
