// High Scores
// ------------
// NOTE • Netlify's storage isn't there on a test machine, so these drive the rules and the storage code
// directly, against the local stand-in that ships with @netlify/blobs. No browser needed.

// Imports
// ------------
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { BlobsServer } from '@netlify/blobs/server';
import { expect, test } from '@playwright/test';
import { cleanName, isAllowedName } from '../src/data/highScores/names';
import { isOpenBoard, readSubmission } from '../src/data/highScores/rules';
import { claimTicket, getSecret, getTop, saveScore, tidy, toPublicId } from '../src/data/highScores/store';
import { issueTicket, readTicket } from '../src/data/highScores/ticket';

// Setup
// ------------
const NOW = Date.UTC(2026, 11, 29, 18);
const HOUR_MS = 3_600_000;
const PLAYER = '3f2b8c1e-0000-4000-8000-000000000001';
const TOKEN = 'test';

let server: BlobsServer;
let directory: string;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
	directory = await mkdtemp(path.join(tmpdir(), 'high-scores-'));
	server = new BlobsServer({ directory, token: TOKEN });
	const { port } = await server.start();
	const url = `http://localhost:${port}`;
	const context = { edgeURL: url, uncachedEdgeURL: url, siteID: 'test', token: TOKEN };
	process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify(context)).toString('base64');
});

test.afterAll(async () => {
	await server.stop();
	await rm(directory, { recursive: true });
	delete process.env.NETLIFY_BLOBS_CONTEXT;
});

// Tests
// ------------
// Protects the boards from scores no run could have produced
test('only possible scores are accepted', () => {
	const run = { name: 'JOE', player: PLAYER, ticket: 'x', value: 150_000, seconds: 90 };
	expect(readSubmission('run', run)).toMatchObject({ value: 150_000 });
	expect(readSubmission('run', { ...run, value: 9_000_000 })).toBeNull();
	expect(readSubmission('run', { ...run, seconds: 1 })).toBeNull();
	expect(readSubmission('run', { ...run, value: 1.5 })).toBeNull();
	expect(readSubmission('run', { ...run, player: '../x' })).toBeNull();
	expect(readSubmission('run', null)).toBeNull();
	// A daily run is ranked by its time, which has to match how long it took
	expect(readSubmission('2026-12-29', { ...run, value: 9120, seconds: 91.2 })).toMatchObject({ value: 9120 });
	expect(readSubmission('2026-12-29', { ...run, value: 6500, seconds: 91.2 })).toBeNull();
	expect(readSubmission('2026-12-29', { ...run, value: 3000, seconds: 30 })).toBeNull();
});

test('only the boards in play are open', () => {
	for (const board of ['run', 'horde', '2026-12-29', '2026-12-28']) expect(isOpenBoard(board, NOW)).toBe(true);
	for (const board of ['2026-12-27', '2026-12-30', 'secret', 'tickets', '../run', ''])
		expect(isOpenBoard(board, NOW)).toBe(false);
});

test('names are cleaned up and rude ones refused', () => {
	expect(cleanName('  joe   ben-taylor!! ')).toBe('JOE BENTAY');
	expect(cleanName('<b>')).toBe('B');
	for (const name of ['JOE', 'ARLO', 'SCUNTHORPE', 'PENISTONE', 'COCKPIT']) expect(isAllowedName(name)).toBe(true);
	for (const name of ['', 'FUCK', 'F U C K', 'SH1T', 'HITLER', 'KKK']) expect(isAllowedName(name)).toBe(false);
});

// Protects against made-up scores: a ticket can't be forged, moved to another board, or used early
test('a ticket proves the run took as long as it says', () => {
	const ticket = issueTicket('secret', 'run', NOW);
	const later = NOW + 90_000;
	expect(readTicket('secret', 'run', ticket, 90, later)).toBeTruthy();
	expect(readTicket('secret', 'run', ticket, 200, later)).toBeNull();
	expect(readTicket('secret', 'horde', ticket, 90, later)).toBeNull();
	expect(readTicket('other', 'run', ticket, 90, later)).toBeNull();
	expect(readTicket('secret', 'run', ticket.replace(String(NOW), String(NOW - HOUR_MS)), 90, later)).toBeNull();
	expect(readTicket('secret', 'run', ticket, 90, NOW + 13 * HOUR_MS)).toBeNull();
	expect(readTicket('secret', 'run', 'nonsense', 90, later)).toBeNull();
});

test('a board keeps one row per player, their best, in order', async () => {
	const row = (player: string, name: string, value: number) => ({ id: toPublicId(player), name, value });
	expect(await getTop('run')).toEqual([]);

	expect(await saveScore('run', row('a', 'JOE', 1000))).toMatchObject({ place: 1 });
	expect(await saveScore('run', row('b', 'ARLO', 3000))).toMatchObject({ place: 1 });
	expect(await saveScore('run', row('c', 'KIM B', 2000))).toMatchObject({ place: 2 });
	// A worse score changes nothing but the name
	expect(await saveScore('run', row('b', 'ARLO T', 500))).toMatchObject({ place: 1, me: { value: 3000 } });
	expect(await saveScore('run', row('a', 'JOE', 4000))).toMatchObject({ place: 1 });
	expect((await getTop('run')).map(({ name, value }) => [name, value])).toEqual([
		['JOE', 4000],
		['ARLO T', 3000],
		['KIM B', 2000],
	]);

	// Daily runs are times, so the lowest wins
	const day = new Date().toISOString().slice(0, 10);
	await saveScore(day, row('a', 'JOE', 9500));
	await saveScore(day, row('b', 'ARLO', 9120));
	expect((await getTop(day)).map(({ name }) => name)).toEqual(['ARLO', 'JOE']);
});

test('two players posting at once both land', async () => {
	const players = Array.from({ length: 12 }, (_, index) => `player-${index}`);
	await Promise.all(
		players.map((player, index) =>
			saveScore('horde', { id: toPublicId(player), name: `P${index}`, value: 1000 + index })
		)
	);
	const rows = await getTop('horde');
	expect(rows).toHaveLength(10);
	expect(rows[0]).toMatchObject({ name: 'P11', value: 1011 });
});

test('a ticket belongs to one player, and old data is cleared', async () => {
	expect(await getSecret()).toBe(await getSecret());
	const fresh = `${Date.now()}.nonce`;
	expect(await claimTicket(fresh, 'a')).toBe(true);
	expect(await claimTicket(fresh, 'a')).toBe(true);
	expect(await claimTicket(fresh, 'b')).toBe(false);

	const expired = `${Date.now() - 13 * HOUR_MS}.nonce`;
	await claimTicket(expired, 'a');
	await saveScore('2026-01-01', { id: toPublicId('a'), name: 'OLD', value: 9000 });
	expect(await getTop('2026-01-01')).toHaveLength(1);
	await tidy();
	expect(await getTop('2026-01-01')).toEqual([]);
	expect(await claimTicket(fresh, 'b')).toBe(false);
	expect(await claimTicket(expired, 'b')).toBe(true);
	expect(await getTop('run')).toHaveLength(3);
});

// Protects the site off Netlify: no storage means no board, never a broken page
test('the endpoints answer without storage', async ({ request }) => {
	expect((await request.get('/api/fetch-scores/nonsense/')).status()).toBe(404);
	expect([200, 503]).toContain((await request.get('/api/fetch-scores/run/')).status());
	expect([200, 503]).toContain((await request.post('/api/fetch-scores/run/start/')).status());
	expect((await request.post('/api/fetch-scores/run/', { data: { value: 1 } })).status()).toBe(400);
});
