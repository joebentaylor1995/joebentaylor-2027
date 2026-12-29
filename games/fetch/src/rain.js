// The falling code that draws the 404, and then whatever the game wants to show while it loads.
// It normally runs in a worker, on its own thread, so it keeps moving while the main thread and the graphics chip are busy. It can also run on the page.
const VS = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
const FS = `precision highp float;
uniform vec2 res,point;uniform float cs,t,still,morph,smash,night,open_,hot,flick;uniform sampler2D glyphs,a,b;uniform vec4 fa,fb;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}float h2(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
float pic(sampler2D s,vec4 f,vec2 q){vec2 u=(q-f.xy)/f.zw;if(u.x<0.||u.x>1.||u.y<0.||u.y>1.)return 0.;return texture2D(s,u).r;}
float drop(float c,float y,float k){float v=(.10+h1(c+k*17.)*.22)*(1.-still*.92),L=1.35+h1(c*3.+k)*.9,q=fract((y+t*v+h1(c*7.+k*3.)*9.)/L);return pow(q,7.);}
void main(){
  vec2 px=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y);float col=floor(px.x/cs),row=floor(px.y/cs),y=row*cs/res.y;vec2 cell=vec2(col,row),q=(cell+.5)*cs;
  // smashing it: every column lets go at its own moment and falls, and rows tear sideways
  float go=clamp(smash*1.7-h1(col+3.)*.7,0.,1.),fall=go*go*1.5*res.y,tear=step(.80,h2(vec2(floor(row/3.),floor(t*13.))))*smash*(1.-smash)*4.*(h1(floor(row/3.)+floor(t*13.))-.5)*.22*res.x;
  vec2 lean=(point-.5)*vec2(-.018,-.012)*res;
  float A=pic(a,fa,q+vec2(tear,-fall)+lean)*(1.-go*.35),deep=0.;for(int i=1;i<4;i++){float k=float(i);deep=max(deep,pic(a,fa,q+vec2(tear,-fall)+lean-vec2(k*.017,k*.002)*res.x*(1.+(point.x-.5)*1.6))*(.34-.08*k));}
  float B=pic(b,fb,q+lean);B=mix(B,B*B*(3.-2.*B)*1.15,night);float m=smoothstep(0.,.16,morph*1.16-(h2(cell*1.37)*.45+(1.-abs(q.x/res.x-.5)*2.)*.0+y*.55)*1.0);
  float art=mix(max(A,deep),B,m),edge=m*(1.-m)*4.;
  // now and then the number is him, for a moment
  if(flick>0.){float rw=floor(row/2.),k=floor(t*21.),s=(h2(vec2(rw,k))-.5)*step(.72,h1(rw+k*3.1))*.16*res.x*(1.+step(flick,.5));float C=pic(b,fb,q+vec2(s,0.));float on=step(h1(rw*1.7+k)*.8,flick);art=mix(max(A,deep)*.55,C*1.12,on);edge=step(.9,h1(rw+k*5.))*.35*art;}
  float r=max(drop(col,-y*res.y/res.x*1.2,0.),drop(col+.5,-y*res.y/res.x*1.2,4.)*.7);
  float id=floor(h2(cell+floor(t*(1.5+h1(col)*7.)*(1.-still)+h2(cell)*9.))*63.99);vec2 g=fract(px/cs);g=clamp((g-.5)*1.02+.5,0.,1.);float ink=texture2D(glyphs,(vec2(mod(id,8.),floor(id/8.))+vec2(g.x,g.y))/8.).r;
  float lum=ink*(r*.30+art*(.30+r*1.5)+art*art*.55+edge*.9)+art*.17;
  lum*=1.-night*smoothstep(.70,.80,y)*.88;
  vec3 sky=mix(vec3(.071,.071,.075),vec3(.086,.325,1.),smoothstep(.02,1.,y));sky=mix(sky,vec3(.008,.022,.055)+vec3(.0,.035,.12)*y,night);
  vec3 c=sky+mix(vec3(.12,.42,1.),vec3(.78,.95,1.),clamp(lum*.95,0.,1.))*lum*1.25;c=mix(c,c*vec3(1.6,.35,.55)+vec3(.05,0.,.02),hot*art);
  // lifting: the columns drop away and leave what is behind
  float lift=open_*1.55-h1(col*1.7)*.5,cut=step(y,lift)*step(.0005,open_),rim=exp(-abs(y-lift)*26.)*step(.001,open_);c+=vec3(.35,.8,1.)*ink*rim*1.6;float al=1.-cut;
  gl_FragColor=vec4(c*al,al);
}`;
const W3 = 1024,
	H3 = 512;
function atlas(mk) {
	const c = mk(512, 512),
		x = c.getContext('2d'),
		S = 'ABCDEFGHJKLMNPRSTUVXYZ0123456789012345678953<>/|+*=:;$%&#@!?{}[]~^-_';
	x.fillStyle = '#000';
	x.fillRect(0, 0, 512, 512);
	x.fillStyle = '#fff';
	x.font = '600 58px ui-monospace, Menlo, Consolas, monospace';
	x.textAlign = 'center';
	x.textBaseline = 'middle';
	for (let i = 0; i < 64; i++) x.fillText(S[i], ((i % 8) + 0.5) * 64, ((i >> 3) + 0.54) * 64);
	return c;
}
// the number itself, drawn big
function number(mk, s) {
	const c = mk(W3, H3),
		x = c.getContext('2d');
	x.fillStyle = '#000';
	x.fillRect(0, 0, W3, H3);
	x.fillStyle = '#fff';
	x.textAlign = 'center';
	x.textBaseline = 'alphabetic';
	let f = 520;
	const set = () => {
		x.font = `500 ${f}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
	};
	set();
	const w = x.measureText(s).width;
	f = Math.min((f * W3 * 0.94) / w, 640);
	set();
	try {
		x.filter = 'blur(2px)';
	} catch {}
	x.fillText(s, W3 / 2, H3 / 2 + f * 0.355);
	return c;
}
export function rain(canvas, o, tell = () => 0) {
	const gl = canvas.getContext('webgl', {
		alpha: true,
		premultipliedAlpha: true,
		antialias: false,
		depth: false,
		powerPreference: 'low-power',
	});
	if (!gl) throw new Error('no webgl');
	const mk = (w, h) => {
		if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
		const c = document.createElement('canvas');
		c.width = w;
		c.height = h;
		return c;
	};
	const sh = (k, s) => {
			const x = gl.createShader(k);
			gl.shaderSource(x, s);
			gl.compileShader(x);
			if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x));
			return x;
		},
		pr = gl.createProgram();
	gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
	gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
	gl.linkProgram(pr);
	gl.useProgram(pr);
	const vb = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, vb);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
	const lp = gl.getAttribLocation(pr, 'p');
	gl.enableVertexAttribArray(lp);
	gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
	const U = {},
		u = n => (U[n] ??= gl.getUniformLocation(pr, n)),
		tex = src => {
			const x = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, x);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
			for (const [k, v] of [
				[gl.TEXTURE_MIN_FILTER, gl.LINEAR],
				[gl.TEXTURE_MAG_FILTER, gl.LINEAR],
				[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
				[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
			])
				gl.texParameteri(gl.TEXTURE_2D, k, v);
			return { x, w: src.width, h: src.height };
		};
	const G = tex(atlas(mk)),
		pics = { 404: { ...tex(number(mk, '404')), num: 1 } },
		S = {
			w: 1,
			h: 1,
			dpr: 1,
			px: 0.5,
			py: 0.5,
			tx: 0.5,
			ty: 0.5,
			a: '404',
			b: '404',
			m: 0,
			mt: 0,
			smash: 0,
			smT: 0,
			night: 0,
			nT: 0,
			open: 0,
			opT: 0,
			still: o.still ? 1 : 0,
			hot: 0,
			dead: false,
			queue: null,
		};
	// where a picture sits: the number is centred above the words, everything else fills the frame
	const fit = p => {
		const W = S.w,
			H = S.h,
			tall = H > W;
		let w, h, y;
		if (p.face && !S.smT) {
			h = Math.min(W * (tall ? 0.98 : 0.62), H * (tall ? 0.56 : 0.7));
			w = (h * p.w) / p.h;
			y = H * (tall ? 0.36 : 0.4) - h * 0.5;
		} else if (p.num) {
			w = Math.min(W * (tall ? 1.04 : 0.82), H * 1.18);
			h = (w * p.h) / p.w;
			y = H * (tall ? 0.36 : 0.42) - h / 2;
		} else {
			const k = Math.min((W * (tall ? 1.5 : 1)) / p.w, (H * (tall ? 0.56 : 0.7)) / p.h);
			w = p.w * k;
			h = p.h * k;
			y = H * (tall ? 0.4 : 0.39) - h / 2;
		}
		return [(W - w) / 2, y, w, h];
	};
	const size = q => {
		S.dpr = q.dpr;
		S.w = canvas.width = Math.max(1, Math.round(q.w * q.dpr));
		S.h = canvas.height = Math.max(1, Math.round(q.h * q.dpr));
		gl.viewport(0, 0, S.w, S.h);
	};
	size(o);
	const load = async (k, url) => {
		try {
			const b = await createImageBitmap(await (await fetch(url)).blob());
			pics[k] = tex(b);
			if (k === 'arlo') pics[k].face = 1;
			b.close?.();
			tell({ have: k });
			if (S.queue === k) {
				S.queue = null;
				act.show(k);
			}
		} catch {}
	};
	const act = {
		size,
		point: q => {
			S.tx = q.x;
			S.ty = q.y;
		},
		load: q => {
			for (const k in q) load(k, q[k]);
		},
		// turn into another picture. One change at a time: a new one waits for the last to settle
		show: k => {
			if (!pics[k]) {
				S.queue = k;
				return;
			}
			if (S.b === k) return;
			S.a = S.b;
			S.b = k;
			S.m = 0;
			S.mt = 1;
			S.smash = S.smT = 0;
		},
		cycle: l => {
			S.list = l;
			S.next = 5.2;
		},
		smash: k => {
			S.smT = 1;
			S.nT = 1;
			S.after = k;
		},
		open: () => {
			S.opT = 1;
		},
		hot: v => {
			S.hot = v;
		},
		stop: () => {
			S.dead = true;
		},
		still: v => {
			S.still = v ? 1 : 0;
		},
	};
	let last = 0,
		clock = 3,
		n = 0;
	const raf =
		typeof requestAnimationFrame === 'function'
			? f => requestAnimationFrame(f)
			: f => setTimeout(() => f(performance.now()), 16);
	const to = (v, g, r) => (v < g ? Math.min(g, v + r) : Math.max(g, v - r));
	const draw = now => {
		if (S.dead) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
			return;
		}
		raf(draw);
		const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
		last = now;
		clock += dt;
		S.px += (S.tx - S.px) * Math.min(1, dt * 3);
		S.py += (S.ty - S.py) * Math.min(1, dt * 3);
		S.m = to(S.m, S.mt, dt / 1.5);
		S.night = to(S.night, S.nT, dt / 1.4);
		if (S.smT) {
			S.smash = to(S.smash, 1, dt / 1.15);
			if (S.smash >= 1) {
				const k = S.after;
				if (k && pics[k]) {
					S.after = null;
					S.a = '404';
					S.b = k;
					S.m = 0;
					S.mt = 1;
					S.smT = 2;
					S.broken = 1;
				}
			}
		}
		if (S.opT) {
			S.open = to(S.open, 1, dt / 1.05);
			if (S.open >= 1 && !S.told) {
				S.told = 1;
				tell({ opened: 1 });
			}
		}
		// the flicker: twice in quick succession, then nothing for a while
		let fl = 0;
		if (!S.smT && !S.still && pics.arlo && !S.opT) {
			S.fw = (S.fw ?? 2.6) - dt;
			if (S.fw < 0) {
				S.ft = (S.ft ?? 0) + dt;
				const q = S.ft;
				if (!S.fs) {
					S.fs = 1;
					tell({ pup: 0.62 });
				}
				fl = q < 0.07 ? 0.45 : q < 0.12 ? 0 : q < 0.48 ? 1 : q < 0.53 ? 0.3 : q < 0.62 ? 0.8 : 0;
				if (q > 0.66) {
					S.ft = 0;
					S.fs = 0;
					S.fw = 3.6 + Math.random() * 3.6;
				}
			}
		}
		if (S.list && !S.opT && S.broken && (S.next -= dt) < 0) {
			const k = S.list[0];
			S.next = 4.4;
			if (pics[k]) {
				S.list.push(S.list.shift());
				act.show(k);
				tell({ showing: k });
			}
		}
		const A = pics[S.a],
			B = fl ? pics.arlo : pics[S.b],
			fA = fit(A),
			fB = fit(B),
			f1 = (k, v) => gl.uniform1f(u(k), v),
			bind = (i, k, p) => {
				gl.activeTexture(gl.TEXTURE0 + i);
				gl.bindTexture(gl.TEXTURE_2D, p.x);
				gl.uniform1i(u(k), i);
			};
		bind(0, 'glyphs', G);
		bind(1, 'a', A);
		bind(2, 'b', B);
		gl.uniform2f(u('res'), S.w, S.h);
		gl.uniform2f(u('point'), S.px, S.py);
		gl.uniform4f(u('fa'), ...fA);
		gl.uniform4f(u('fb'), ...fB);
		f1('cs', Math.max(5, Math.round(Math.max(5.2, Math.min(S.w, S.h * 1.5) / S.dpr / 168) * S.dpr)));
		f1('t', clock);
		f1('still', S.still);
		f1('morph', S.m);
		f1('smash', S.a === '404' && S.smT ? S.smash : 0);
		f1('night', S.night);
		f1('open_', S.open);
		f1('hot', S.hot);
		f1('flick', fl);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		if (++n === 2) tell({ ok: 1 });
	};
	raf(draw);
	return act;
}
// in a worker: the page sends the canvas first, then one small message for each thing that happens
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
	let r = null;
	self.onmessage = e => {
		const m = e.data;
		if (m.canvas) {
			try {
				r = rain(m.canvas, m, q => self.postMessage(q));
			} catch (x) {
				self.postMessage({ bad: String(x) });
			}
		} else for (const k in m) r?.[k]?.(m[k]);
	};
}
