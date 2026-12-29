// The way in. This part is tiny and never waits for the game: the 404 is drawn by its own thread, and the game loads behind it
(function () {
	var $ = function (i) {
			return document.getElementById(i);
		},
		el = $('load'),
		at = 0,
		over = false,
		ready = false,
		played = 0,
		started = false,
		lifted = false,
		since = Date.now(),
		K = 'fetch-boot-2',
		st = {},
		auto = __HOOKS__ && (window.__test || window.__auto),
		host = null;
	// inside the site's 404 page: the page gives us the sound that its Play button woke, and a way back
	try {
		host = (parent !== window && parent.fetchHost) || null;
	} catch (e) {}
	// phones get smaller textures. If the page was killed last time, come back lighter: 1 is plain, 2 is plain and on WebGL
	var phone = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 1,
		calm = matchMedia('(prefers-reduced-motion:reduce)').matches,
		save = function () {
			try {
				localStorage.setItem(K, JSON.stringify(st));
			} catch (e) {}
		};
	try {
		st = JSON.parse(localStorage.getItem(K)) || {};
	} catch (e) {}
	var where = st.at || 0,
		died = phone && st.open && Date.now() - st.t < 864e5;
	if (!phone || Date.now() - (st.t || 0) > 2592e5) st = {};
	// closing the app mid-drive looks the same as a crash, so that has to happen twice. Leaving while the 404 is up is not a crash at all
	if (died && where < 1) died = false;
	if (died && where > 99) {
		st.n = (st.n || 0) + 1;
		if (st.n < 2) died = false;
		else st.n = 0;
	}
	if (died) st.tier = (st.tier || 0) + 1;
	if ((st.tier || 0) > 3) st.tier = 3;
	st.open = 0;
	st.at = 0;
	st.t = Date.now();
	save();
	window.__phone = phone;
	window.__tier = st.tier || 0;
	addEventListener('pagehide', function () {
		st.open = 0;
		save();
	});
	document.addEventListener('visibilitychange', function () {
		st.open = document.hidden || !started ? 0 : 1;
		st.t = Date.now();
		save();
	});
	// ---- the rain ----
	var W = null,
		R = null,
		cv = $('rain'),
		url = function (u) {
			return new URL(u, document.baseURI).href;
		},
		pics = PICTURES,
		main = SCRIPTS.main,
		rain = SCRIPTS.rain,
		restart = function () {
			if (host) host.restart();
			else location.reload();
		},
		box = function () {
			return {
				w: innerWidth,
				h: innerHeight,
				dpr: Math.min(devicePixelRatio || 1, phone ? 1.5 : 1.5),
				still: calm,
			};
		},
		say = function (m) {
			if (W) W.postMessage(m);
			else if (R) for (var k in m) R[k] && R[k](m[k]);
			else later.push(m);
		},
		later = [],
		flush = function () {
			var q = later;
			later = [];
			q.forEach(say);
		};
	var TIPS = {
		car: 'Slide through the tight bends. When it sparks, let go.',
		agent: 'Agents will ram you. ' + (phone ? 'Tap' : 'Click') + ' anywhere to hit back.',
		her: 'She tears up the road. Boost past her wrist while it is stuck.',
		arlo: 'One bark means come this way. Two means look out.',
		front: 'Reach the exit before the collapse reaches you.',
	};
	var tip = function (k) {
		var t = $('tip');
		t.classList.add('off');
		setTimeout(function () {
			t.textContent = TIPS[k] || '';
			t.classList.remove('off');
		}, 360);
	};
	var hear = function (m) {
		if (m.ok) {
			el.classList.add('lit');
			clearTimeout(dead);
		}
		if (m.showing) tip(m.showing);
		if (m.bad) onpage();
	};
	var onpage = function () {
		clearTimeout(dead);
		if (R) return;
		try {
			W && W.terminate();
		} catch (e) {}
		W = null;
		var c = cv.cloneNode();
		cv.replaceWith(c);
		cv = c;
		import(url(rain))
			.then(function (m) {
				R = m.rain(c, box(), hear);
				first();
				flush();
			})
			.catch(function () {});
	};
	var first = function () {
			say({
				load: {
					car: url(pics.car),
					agent: url(pics.agent),
					her: url(pics.her),
					front: url(pics.front),
					arlo: url(pics.face),
				},
			});
		},
		dead = 0;
	if (!auto) {
		try {
			if (!cv.transferControlToOffscreen) throw 0;
			W = new Worker(url(rain), { type: 'module' });
			W.onmessage = function (e) {
				hear(e.data);
			};
			W.onerror = onpage;
			var off = cv.transferControlToOffscreen(),
				o = box();
			o.canvas = off;
			W.postMessage(o, [off]);
			dead = setTimeout(onpage, 3500);
			first();
		} catch (e) {
			onpage();
		}
		addEventListener('resize', function () {
			if (!lifted) say({ size: box() });
		});
		addEventListener(
			'pointermove',
			function (e) {
				if (!lifted && e.pointerType === 'mouse')
					say({ point: { x: e.clientX / innerWidth, y: e.clientY / innerHeight } });
			},
			{ passive: true }
		);
	}
	// ---- the game ----
	var begin = function () {
		if (started) return;
		started = true;
		since = Date.now();
		st.open = 1;
		st.t = Date.now();
		save();
		var s = document.createElement('script');
		s.type = 'module';
		s.src = url(main);
		s.onerror = window.__broke;
		document.head.append(s);
	};
	// a sound context and the song both have to be woken by a tap, and this is the only one there is before the drive
	var vol = function (k) {
		try {
			var v = JSON.parse(localStorage.getItem('fetch-sound'));
			return v && v[k] >= 0 && v[k] <= 1 ? Math.pow(v[k], 1.7) : 1;
		} catch (e) {
			return 1;
		}
	};
	// the music: four songs, played one after another. Each streams from its own file, so only the one that is playing gets downloaded. A new visit starts on the next one
	var tunes = SONGS,
		tune = (window.__tune = {
			i: 0,
			name: function () {
				return tunes[tune.i][1];
			},
			put: function (a, i) {
				tune.i = ((i % tunes.length) + tunes.length) % tunes.length;
				a.src = tunes[tune.i][0];
				try {
					localStorage.setItem('fetch-song', (tune.i + 1) % tunes.length);
				} catch (e) {}
				tune.said && tune.said();
			},
			next: function () {
				var a = window.__song;
				if (!a) return;
				var go = !a.paused || a.ended;
				tune.put(a, tune.i + 1);
				if (go) a.play().catch(function () {});
			},
			make: function () {
				if (window.__song) return window.__song;
				var a = (window.__song = host ? host.song : new Audio()),
					n = 0;
				a.crossOrigin = 'anonymous';
				try {
					n = +localStorage.getItem('fetch-song') || 0;
				} catch (e) {}
				a.playsInline = true;
				a.addEventListener('ended', function () {
					tune.next();
				});
				tune.put(a, n);
				return a;
			},
		});
	var wake = function () {
		try {
			var A = window.AudioContext || window.webkitAudioContext;
			if (A && !window.__ac) {
				window.__ac = (host && host.audio) || new A();
				window.__ac.resume && window.__ac.resume();
			}
			tune.make();
			var v = vol('music'),
				c = window.__ac;
			if (c && !window.__wall && c.createMediaElementSource) {
				var T = matchMedia('(pointer:coarse)').matches,
					W = {
						s: (host && host.source) || c.createMediaElementSource(window.__song),
						a: c.createBiquadFilter(),
						b: c.createBiquadFilter(),
						g: c.createGain(),
					};
				W.a.type = W.b.type = 'lowpass';
				W.a.frequency.value = W.b.frequency.value = T ? 560 : 340;
				W.g.gain.value = 0;
				W.g.gain.setTargetAtTime((T ? 0.45 : 0.25) * v, c.currentTime, 0.5);
				if (host) {
					host.source = W.s;
					W.s.disconnect();
				}
				W.s.connect(W.a);
				W.a.connect(W.b);
				W.b.connect(W.g);
				W.g.connect(c.destination);
				window.__wall = W;
			}
			window.__song.volume = window.__wall ? 1 : 0.2 * v;
			window.__song.muted = !v;
			window.__song.play().catch(function () {});
		} catch (e) {}
	};
	var play = function () {
		if (played) return;
		played = performance.now();
		wake();
		el.classList.add('wait');
		tip('arlo');
		say({ smash: 'arlo' });
		say({ cycle: ['car', 'agent', 'her', 'front', 'arlo'] });
		try {
			sessionStorage.setItem('fetch-go', '1');
		} catch (e) {}
		begin();
		if (ready) lift();
	};
	// lift the rain once the game is really drawing behind it, but never so fast that breaking the 404 is a flash
	var lift = function () {
		if (lifted || !played) return;
		var left = 3300 - (performance.now() - played);
		if (left > 0 && !auto) {
			setTimeout(lift, left);
			return;
		}
		lifted = true;
		$('loadb').style.transform = 'scaleX(1)';
		$('loadn').textContent = '100%';
		try {
			sessionStorage.removeItem('fetch-go');
		} catch (e) {}
		L.up = true;
		var go = function () {
			window.__enter && window.__enter();
			el.classList.add('lift');
			say({ open: 1 });
			setTimeout(
				function () {
					say({ stop: 1 });
					setTimeout(function () {
						try {
							W && W.terminate();
						} catch (e) {}
						el.remove();
					}, 120);
				},
				calm ? 300 : 1250
			);
		};
		if (auto) el.remove(), window.__enter && window.__enter();
		else setTimeout(go, 120);
	};
	var L = (window.__load = {
		up: false,
		set: function (p, t) {
			if (over) return;
			since = Date.now();
			at = Math.max(at, p);
			$('loadb').style.transform = 'scaleX(' + at + ')';
			$('loadn').textContent = Math.round(at * 100) + '%';
			if (Math.round(at * 100) !== st.at) {
				st.at = Math.round(at * 100);
				save();
			}
		},
		done: function () {
			if (over) return;
			over = true;
			ready = true;
			st.at = 100;
			save();
			clearInterval(tm);
			lift();
		},
		fail: function (t) {
			if (over) return;
			over = true;
			clearInterval(tm);
			st.open = 0;
			save();
			el.classList.add('wait', 'bad');
			say({ hot: 1 });
			$('loadt').textContent = t;
		},
		// the graphics card gave up. Start again, lighter, twice at most
		lost: function () {
			if ((st.tier || 0) < 3) {
				st.tier = (st.tier || 0) + 1;
				st.open = 0;
				save();
				restart();
			} else L.fail('The graphics card stopped at ' + st.at + '%. Close other apps and tabs, then try again.');
		},
	});
	var n = 0,
		slow = false,
		tm = setInterval(function () {
			if (!started) return;
			var q = Date.now() - since;
			if (played && !slow && performance.now() - played > 14000) {
				slow = true;
				$('loadt').textContent = 'The first time is the slowest';
			}
			if (q > (phone ? 80000 : 180000) && !over) {
				if ((st.tier || 0) < 2) st.tier = (st.tier || 0) + 1;
				L.fail('This is taking too long. A lighter version should get you in.');
			}
			if (at >= 0.12 || !window.performance) return;
			var k = performance.getEntriesByType('resource').filter(function (e) {
				return /\.js(\?|$)/.test(e.name);
			}).length;
			if (k !== n) {
				n = k;
				L.set(Math.min(0.12, (k / 3) * 0.12), 'files');
			}
		}, 150);
	$('loadr').onclick = restart;
	$('play').onclick = play;
	window.__broke = function () {
		L.fail('The game did not load. Check your connection and try again.');
	};
	var again = false;
	try {
		again = sessionStorage.getItem('fetch-go') === '1';
	} catch (e) {}
	if (auto) {
		played = 1;
		begin();
	}
	// it was closed part way through loading: carry on by itself rather than asking for the same tap twice
	else if (host || (again && (died || st.tier))) {
		setTimeout(play, host ? 60 : 500);
	}
	// nothing is downloaded until someone asks for it: plenty of people only mistyped an address
	else $('play').focus({ preventScroll: true });
	[$('back'), $('leave')].forEach(function (a) {
		a.onclick = function (e) {
			if (host) {
				e.preventDefault();
				host.close();
			}
		};
	});
})();
