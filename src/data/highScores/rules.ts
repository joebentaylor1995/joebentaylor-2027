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
const BOARDS = ['run', 'horde'];

// NOTE • Far above real play: a good run scores about 2,000 points a second, and ends with up to 15,000 more
const MAX_POINTS_PER_SECOND = 10_000;
const FINISH_BONUS = 20_000;
export const MAX_VALUE = 9_999_999;
const MIN_RUN_SECONDS = 5;

const PLAYER_PATTERN = /^[a-z0-9-]{16,64}$/i;

// Exports
// ------------
export const isBoard = (board: string) => BOARDS.includes(board);

const isWholeNumber = (value: unknown): value is number =>
	typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_VALUE;

// Narrows a request body to a submission a run could really have produced, or null
export const readSubmission = (body: unknown): Submission | null => {
	if (!body || typeof body !== 'object') return null;
	const { name, player, ticket, value, seconds } = body as Record<string, unknown>;

	if (typeof name !== 'string' || typeof player !== 'string' || typeof ticket !== 'string') return null;
	if (!PLAYER_PATTERN.test(player) || !isWholeNumber(value)) return null;
	if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;

	const isPossible = seconds >= MIN_RUN_SECONDS && value <= seconds * MAX_POINTS_PER_SECOND + FINISH_BONUS;
	return isPossible ? { name, player, ticket, value, seconds } : null;
};
