// High Scores — tickets
// ------------
// NOTE • The game asks for a ticket when a run starts and hands it back with the score. It is signed, so it
// can't be made up, and carries the time it was issued, so a two-minute run can't be posted after ten seconds.

// Imports
// ------------
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

// Constants
// ------------
const MAX_AGE_MS = 12 * 3_600_000;
// The game's clock and ours never quite agree
const CLOCK_SLACK_SECONDS = 3;

// Helpers
// ------------
const sign = (secret: string, text: string) => createHmac('sha256', secret).update(text).digest('base64url');

const isSame = (a: string, b: string) => {
	const [left, right] = [Buffer.from(a), Buffer.from(b)];
	return left.length === right.length && timingSafeEqual(left, right);
};

// Exports
// ------------
export const issueTicket = (secret: string, board: string, now = Date.now()) => {
	const text = `${board}.${now}.${randomUUID()}`;
	return `${text}.${sign(secret, text)}`;
};

// The ticket's own id if it is ours, for this board, and old enough for a run of this length. Otherwise null
export const readTicket = (secret: string, board: string, ticket: string, seconds: number, now = Date.now()) => {
	const [ticketBoard, issued, nonce, signature, ...rest] = ticket.split('.');
	if (!nonce || !signature || rest.length > 0 || ticketBoard !== board) return null;
	if (!isSame(signature, sign(secret, `${ticketBoard}.${issued}.${nonce}`))) return null;

	const age = now - Number(issued);
	return age <= MAX_AGE_MS && age / 1000 >= seconds - CLOCK_SLACK_SECONDS ? `${issued}.${nonce}` : null;
};

export const isExpired = (ticketId: string, now = Date.now()) => now - Number(ticketId.split('.')[0]) > MAX_AGE_MS;
