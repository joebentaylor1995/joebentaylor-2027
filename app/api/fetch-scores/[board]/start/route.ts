// High Scores — start of a run
// ------------
// NOTE • The game calls this as a run begins. The ticket it gets back proves when that was, and has to come
// with the score (see src/data/highScores/ticket.ts).

// Imports
// ------------
import { type NextRequest, NextResponse } from 'next/server';
import { isOpenBoard } from '@/data/highScores/rules';
import { getSecret } from '@/data/highScores/store';
import { issueTicket } from '@/data/highScores/ticket';

// Constants
// ------------
const NO_STORE = { 'Cache-Control': 'no-store' };

// Exports
// ------------
export const POST = async (_request: NextRequest, { params }: { params: Promise<{ board: string }> }) => {
	const { board } = await params;
	if (!isOpenBoard(board)) return NextResponse.json({ error: 'board' }, { status: 404, headers: NO_STORE });

	try {
		return NextResponse.json({ ticket: issueTicket(await getSecret(), board) }, { headers: NO_STORE });
	} catch (error: unknown) {
		console.error('High scores are unavailable:', error);
		return NextResponse.json({ error: 'unavailable' }, { status: 503, headers: NO_STORE });
	}
};
