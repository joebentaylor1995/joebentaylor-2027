// High Scores — storage
// ------------
// NOTE • Kept in Netlify Blobs, which needs no account, key or database: Netlify connects it to the site by
// itself. It has no transactions, so nothing here reads a file, changes it and writes it back. Each score is
// an empty file whose NAME holds everything (board, value, player, name), so two players posting at once
// can't overwrite each other, and listing a board's file names is the whole read.
//
//   run/09849360.3f9a1c0b7d2e.JOE     points are stored as "how far below the maximum", so best sorts first
//   2026-12-29/00009120.3f9a….JOE     a daily run's time, in hundredths of a second

// Imports
// ------------
import { createHash, randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { isBetter, isDay, MAX_VALUE, type Row } from './rules';
import { isExpired } from './ticket';

// Constants
// ------------
// NOTE • Netlify shares one site's storage between every deploy, so previews get a board of their own
// (set in next.config.js)
const STORE_NAME = process.env.FETCH_SCORES_STORE || 'fetch-scores-preview';
const SECRET_KEY = 'secret';
const TICKETS = 'tickets/';

// How many players each board keeps, and how many the game is sent
const KEPT_ROWS = 200;
const SHOWN_ROWS = 10;
const KEPT_DAYS = 7;
const DAY_MS = 86_400_000;

const VALUE_DIGITS = 8;
const PLAYER_ID_LENGTH = 12;
const ROW_PATTERN = /^(\d{8})\.([0-9a-f]{12})\.([A-Z0-9_]{1,10})$/;
const SECRET_BYTES = 32;
const REQUEST_TIMEOUT_MS = 8000;

// Types
// ------------
interface StoredRow extends Row {
	key: string;
}

// Helpers
// ------------
// NOTE • Why the signal: Next shares identical fetches by handing out copies of the reply, and the storage
// library then waits forever to discard its copy whenever a file isn't there. Next leaves a request with a
// signal alone, and it stops a slow one from hanging too
const request: typeof fetch = (input, init) =>
	fetch(input, { ...init, cache: 'no-store', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

const open = () => getStore({ name: STORE_NAME, consistency: 'strong', fetch: request });

const toKey = (board: string, { id, name, value }: Row) => {
	const order = isDay(board) ? value : MAX_VALUE - value;
	return `${board}/${String(order).padStart(VALUE_DIGITS, '0')}.${id}.${name.replaceAll(' ', '_')}`;
};

// A file that isn't a score (the local stand-in lists its half-written ones) is left out
const fromKey = (board: string, key: string): StoredRow[] => {
	const [, order, id, name] = ROW_PATTERN.exec(key.slice(board.length + 1)) ?? [];
	if (!name) return [];
	const value = isDay(board) ? Number(order) : MAX_VALUE - Number(order);
	return [{ key, id, name: name.replaceAll('_', ' '), value }];
};

const byKey = (a: StoredRow, b: StoredRow) => (a.key < b.key ? -1 : 1);

const listRows = async (board: string) => {
	const { blobs } = await open().list({ prefix: `${board}/` });
	return blobs.flatMap(({ key }) => fromKey(board, key)).sort(byKey);
};

const removeAll = (keys: string[]) => Promise.all(keys.map(key => open().delete(key)));

const toRow = ({ id, name, value }: StoredRow): Row => ({ id, name, value });

// Exports
// ------------
// Clears used tickets once they have run out, and daily boards after a week
export const tidy = async () => {
	const [tickets, boards] = await Promise.all([open().list({ prefix: TICKETS }), open().list({ directories: true })]);
	const oldest = new Date(Date.now() - KEPT_DAYS * DAY_MS).toISOString().slice(0, 10);
	const oldBoards = boards.directories
		// Listed with or without a slash on the end, depending on where this runs
		.map(directory => directory.replace(/\/$/, ''))
		.filter(board => isDay(board) && board < oldest);
	const oldRows = await Promise.all(oldBoards.map(listRows));

	await removeAll([
		...tickets.blobs.map(({ key }) => key).filter(key => isExpired(key.slice(TICKETS.length))),
		...oldRows.flat().map(({ key }) => key),
	]);
};

// A player is known by a random id kept in their browser. Only its hash is stored or shown, so nobody can
// post as somebody else by reading the board
export const toPublicId = (player: string) =>
	createHash('sha256').update(player).digest('hex').slice(0, PLAYER_ID_LENGTH);

// The key that signs tickets, made the first time it is needed and never sent anywhere
export const getSecret = async () => {
	const store = open();
	const saved = await store.get(SECRET_KEY, { type: 'text' });
	if (saved) return saved;

	await store.set(SECRET_KEY, randomBytes(SECRET_BYTES).toString('hex'), { onlyIfNew: true });
	const secret = await store.get(SECRET_KEY, { type: 'text' });
	if (!secret) throw new Error('The high score secret could not be saved');
	return secret;
};

// One ticket, one player. Posting twice from the same run is fine: a retry after the checkpoint carries on
// the same run, and a request can be sent again after a dropped connection
export const claimTicket = async (ticketId: string, id: string) => {
	const store = open();
	const { modified } = await store.set(TICKETS + ticketId, id, { onlyIfNew: true });
	return modified || (await store.get(TICKETS + ticketId, { type: 'text' })) === id;
};

export const getTop = async (board: string): Promise<Row[]> => (await listRows(board)).slice(0, SHOWN_ROWS).map(toRow);

// Saves a player's best on a board, one row each, and returns the board with their place on it
export const saveScore = async (board: string, row: Row) => {
	const before = await listRows(board);
	const mine = before.filter(({ id }) => id === row.id);
	// NOTE • mine is sorted best first. A worse score still updates the name, so it can be corrected
	const best = mine[0] && !isBetter(board, row.value, mine[0].value) ? mine[0].value : row.value;
	const saved = { ...row, value: best };
	const key = toKey(board, saved);

	await open().set(key, '');
	const rows = [...before.filter(({ id }) => id !== row.id), { ...saved, key }].sort(byKey);
	const kept = new Set(rows.slice(0, KEPT_ROWS).map(kept => kept.key));
	await removeAll([...before.map(old => old.key), key].filter(old => !kept.has(old)));

	const place = rows.findIndex(({ id }) => id === row.id) + 1;
	return {
		place: place <= KEPT_ROWS ? place : null,
		me: saved,
		rows: rows.slice(0, SHOWN_ROWS).map(toRow),
	};
};
