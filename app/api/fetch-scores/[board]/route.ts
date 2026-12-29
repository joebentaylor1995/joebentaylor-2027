// High Scores — a board
// ------------
// NOTE • The global high scores of the driving game behind the 404 page (games/fetch). [board] is 'run',
// 'horde' or the date of a daily run. GET returns the top ten, POST adds a score. See src/data/highScores.

// Imports
// ------------
import { after, type NextRequest, NextResponse } from 'next/server';
import { cleanName, isAllowedName } from '@/data/highScores/names';
import { isOpenBoard, readSubmission } from '@/data/highScores/rules';
import { claimTicket, getSecret, getTop, saveScore, tidy, toPublicId } from '@/data/highScores/store';
import { readTicket } from '@/data/highScores/ticket';

// Constants
// ------------
// NOTE • Netlify answers from its cache for this long, so a busy day doesn't mean a storage read per player.
// Whoever posts a score gets the fresh board straight back with the reply
const CACHE_HEADERS = {
	'Cache-Control': 'public, max-age=0, must-revalidate',
	'Netlify-CDN-Cache-Control': 'public, s-maxage=20, stale-while-revalidate=60',
};
const NO_STORE = { 'Cache-Control': 'no-store' };

// Types
// ------------
interface BoardContext {
	params: Promise<{ board: string }>;
}

// Helpers
// ------------
const refuse = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

// Storage only exists on Netlify, so locally the game simply plays without a board
const unavailable = (error: unknown) => {
	console.error('High scores are unavailable:', error);
	return refuse('unavailable', 503);
};

// Exports
// ------------
export const GET = async (_request: NextRequest, { params }: BoardContext) => {
	const { board } = await params;
	if (!isOpenBoard(board)) return refuse('board', 404);

	try {
		return NextResponse.json({ rows: await getTop(board) }, { headers: CACHE_HEADERS });
	} catch (error: unknown) {
		return unavailable(error);
	}
};

export const POST = async (request: NextRequest, { params }: BoardContext) => {
	const { board } = await params;
	if (!isOpenBoard(board)) return refuse('board', 404);

	const submission = readSubmission(board, await request.json().catch(() => null));
	if (!submission) return refuse('score', 400);

	const name = cleanName(submission.name);
	if (!isAllowedName(name)) return refuse('name', 422);

	try {
		const ticketId = readTicket(await getSecret(), board, submission.ticket, submission.seconds);
		const id = toPublicId(submission.player);
		if (!ticketId || !(await claimTicket(ticketId, id))) return refuse('ticket', 403);

		const result = await saveScore(board, { id, name, value: submission.value });
		after(() => tidy().catch(error => console.error('High scores could not be tidied:', error)));
		return NextResponse.json(result, { headers: NO_STORE });
	} catch (error: unknown) {
		return unavailable(error);
	}
};
