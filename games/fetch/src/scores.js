// The global high scores: the best runs anyone has posted. The site keeps them (app/api/fetch-scores), and this asks for them and shows them.
// Everything here fails quietly. With no connection, or no site around the game, it plays on without a board
const API = '/api/fetch-scores/',
	KEEP = { player: 'fetch-player', name: 'fetch-name', posted: 'fetch-posted' };
const $ = id => document.getElementById(id);
const read = k => {
	try {
		return localStorage.getItem(k) || '';
	} catch {
		return '';
	}
};
const save = (k, v) => {
	try {
		localStorage.setItem(k, v);
	} catch {}
};
// this browser, for the board: a random number that says nothing about who is playing, so one player has one row
const player = () => {
	let id = read(KEEP.player);
	if (!id) save(KEEP.player, (id = crypto.randomUUID?.() || String(Math.random()).slice(2).padEnd(16, '0')));
	return id;
};
// your best on each board, as it was posted: { run: { id, value, place } }
const posted = () => {
	try {
		return JSON.parse(read(KEEP.posted)) || {};
	} catch {
		return {};
	}
};
const ask = async (path, body) => {
	const r = await fetch(API + path + '/', {
		method: body ? 'POST' : 'GET',
		headers: body ? { 'Content-Type': 'application/json' } : {},
		body: body && JSON.stringify(body),
		signal: AbortSignal.timeout?.(12000),
	});
	return { ok: r.ok, ...(await r.json()) };
};
// as you type: capitals, numbers and single spaces, ten at most. The site checks it again
export const clean = v =>
	v
		.toUpperCase()
		.replace(/[^A-Z0-9 ]/g, '')
		.replace(/^ | (?= )/g, '')
		.slice(0, 10);

// ---- a run ----
let run = { board: '', ticket: null };
// every run starts with a ticket, which proves how long the run took when its score is posted
export async function begin(board) {
	const mine = (run = { board, ticket: null });
	for (let i = 0; i < 3 && !mine.ticket && run === mine; i++) {
		if (i) await new Promise(r => setTimeout(r, 4000 * i));
		mine.ticket = await ask(`${board}/start`, {}).then(
			r => r.ticket || null,
			() => null
		);
	}
}

// ---- the boards ----
// what came back when you posted is newer than anything the site has cached, so it is shown for a minute
const fresh = {};
const rowsOf = async board =>
	fresh[board]?.until > Date.now()
		? fresh[board].rows
		: ask(board).then(
				r => (r.ok ? r.rows : null),
				() => null
			);
const show = v => v.toLocaleString('en-GB');
const line = (place, name, value, me) => {
	const e = document.createElement('div');
	e.className = me ? 'me' : '';
	for (const v of [place, name, value]) {
		const s = document.createElement('span');
		s.textContent = v;
		e.append(s);
	}
	return e;
};
const words = t => Object.assign(document.createElement('p'), { textContent: t });
// draw a board, best first, with your own row at the end if it is further down
export async function board(el, name, most = 10) {
	const token = (el.token = {});
	el.replaceChildren(words('Fetching the scores'));
	const rows = await rowsOf(name);
	if (el.token !== token) return;
	if (!rows) {
		el.replaceChildren(words('The scores are out of reach right now.'));
		return;
	}
	const my = posted()[name],
		top = rows.slice(0, most),
		at = rows.findIndex(r => r.id === my?.id);
	el.replaceChildren(...top.map((r, i) => line(i + 1, r.name, show(r.value), i === at)));
	if (my && (at < 0 || at >= most))
		el.append(line(at < 0 ? my.place || '' : at + 1, read(KEEP.name) || 'You', show(my.value), true));
	if (!rows.length) el.append(words('No scores yet. Be the first.'));
}

// ---- posting ----
const nth = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
const SORRY = {
	name: 'Pick another name.',
	ticket: 'This run cannot be posted.',
	score: 'This run cannot be posted.',
};
let last = null;
// after a run: ask for a name, if the run beats what you have on the board already
export function offer(name, value, seconds) {
	const my = posted()[name],
		better = !my || value > my.value;
	$('end').classList.remove('board');
	last = { name, value, seconds };
	$('post').hidden = !(value > 0 && better && run.board === name && run.ticket);
	$('post').classList.remove('done');
	$('tag').value = read(KEEP.name);
	$('postm').textContent = 'Everyone who plays can see it.';
}
async function send() {
	const tag = clean($('tag').value).trim();
	if (!tag) {
		$('postm').textContent = 'Type a name first.';
		$('tag').focus();
		return;
	}
	const { name, value, seconds } = last;
	$('postb').disabled = true;
	$('postm').textContent = 'Posting';
	const r = await ask(name, { name: tag, player: player(), ticket: run.ticket, value, seconds }).catch(() => ({}));
	$('postb').disabled = false;
	if (last.value !== value || last.name !== name) return;
	if (!r.ok) {
		$('postm').textContent = SORRY[r.error] || 'That did not go through. Try again.';
		if (r.error === 'name') $('tag').focus();
		return;
	}
	save(KEEP.name, r.me.name);
	save(KEEP.posted, JSON.stringify({ ...posted(), [name]: { id: r.me.id, value: r.me.value, place: r.place } }));
	fresh[name] = { rows: r.rows, until: Date.now() + 6e4 };
	$('post').classList.add('done');
	$('postm').textContent = r.place ? `${nth(r.place)} in the world.` : 'Posted, but it takes more to make the board.';
	$('end').classList.add('board');
	board($('endL'), name, 5);
}

// ---- the High scores panel ----
const TABS = { run: 'The valley', horde: 'Horde' };
export function setup() {
	const tabs = Object.entries(TABS).map(([k, t]) => {
		const b = document.createElement('button');
		b.type = 'button';
		b.textContent = t;
		b.onclick = () => {
			for (const q of tabs) q.setAttribute('aria-pressed', q === b);
			board($('topL'), k);
		};
		return b;
	});
	$('topT').append(...tabs);
	$('tTop').addEventListener('click', () => tabs[0].onclick());
	$('tag').oninput = e => {
		const v = clean(e.target.value);
		if (v !== e.target.value) e.target.value = v;
	};
	$('post').onsubmit = e => {
		e.preventDefault();
		send();
	};
}
