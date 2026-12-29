// Today's road, and your best time on it. The date is the seed, so everyone drives the same road. Times are kept on this device.
const MINE = 'fetch-days',
	KEEP = 10;
export const today = () => new Date().toISOString().slice(0, 10),
	seedOf = day => +day.replace(/-/g, '');
const load = () => {
	try {
		return JSON.parse(localStorage.getItem(MINE)) || {};
	} catch {
		return {};
	}
};
// the last few days you finished, newest first
export const recent = () =>
	Object.entries(load())
		.filter(([d, t]) => /^\d{4}-\d\d-\d\d$/.test(d) && t > 0)
		.sort((a, b) => (a[0] < b[0] ? 1 : -1))
		.slice(0, KEEP);
export const mine = day => {
	const t = load()[day];
	return t > 0 ? t : null;
};
// keep a time if it beats your last one that day. Returns true when it does
export function finish(day, t) {
	const d = load(),
		best = !(d[day] <= t);
	if (best) {
		d[day] = Math.round(t * 100) / 100;
		try {
			localStorage.setItem(
				MINE,
				JSON.stringify(
					Object.fromEntries([[day, d[day]], ...recent().filter(([k]) => k !== day)].slice(0, KEEP))
				)
			);
		} catch {}
	}
	return best;
}
