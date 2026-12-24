'use strict';

// The options and their settings pane (experiment)
// ------------
// The settings every improved band has
const LIQUID_BAND_DIALS = [
	['kCurve', 'Curve', 0, 135],
	['kGap', 'Space between projects', 0, 500],
	['kRound', 'Corners', 0, 600],
	['kDim', 'Sides turned down', 0, 140],
	['kBlur', 'Motion blur', 0, 300],
];

// `tile` is how tall a project stands on screen (as a fraction of the viewport), for the opening transition to start
// from; `full` options fill the screen with one project; `pixels` caps how many a heavy one draws; scrolling
// drops no rain into the `dry` ones. `band` ones keep the live ribbon's shape and phone layout, apart from what `layout`
// changes; they are clicked and opened as the live one is, except where a `tile` gives the front project's own size,
// measured against the live one. `defaults` gives a shared or band setting another starting value, and `without`
// hides the ones that change nothing there.
// `dials` are its own settings: [uniform, label, lowest, highest, default, unit]. Percentages multiply the look the
// option was designed with, so 100% (or whatever the default is) is always the original; other units go in as they are.
const LIQUID_OPTIONS = [
	{
		id: 1,
		name: 'Meniscus',
		about: 'Tiles of glass that run together like drops.',
		tile: 0.42,
		body: MENISCUS,
		dials: [
			['kGap', 'Gap between projects', 0, 400],
			['kRound', 'Corner roundness', 0, 460],
			['kEdge', 'Glass edge', 20, 250],
			['kMelt', 'Melting on scroll', 0, 200],
		],
	},
	{
		id: 2,
		name: 'Loupe',
		about: 'One thick lens over a dim bed of projects.',
		tile: 0.65,
		body: LOUPE,
		dials: [
			['kRound', 'Lens roundness', 0, 180],
			['kEdge', 'Glass edge', 20, 200],
			['kBeads', 'Side drops', 20, 250],
			['kMelt', 'Melting on scroll', 0, 200],
			['kBack', 'Background brightness', 0, 160],
		],
	},
	{
		id: 3,
		name: 'Black Lake',
		about: 'Screens standing over dark water.',
		tile: 0.5,
		body: LAKE,
		dials: [
			['kGap', 'Spacing', 80, 180],
			['kRise', 'Height above water', 85, 160],
			['kWaves', 'Waves', 0, 300],
			['kMirror', 'Reflection', 0, 200],
		],
	},
	{
		id: 4,
		name: 'Condensation',
		about: 'A steamed-up window you can wipe.',
		tile: 1,
		full: true,
		body: CONDENSATION,
		dials: [
			['kFog', 'Steam', 0, 130],
			['kRain', 'Running drops', 0, 170],
			['kBeads', 'Small drops', 0, 150],
			['kName', 'Written name', 0, 106],
			['kHeal', 'Steaming back over', 0, 400],
		],
	},
	{
		id: 5,
		name: 'Swell',
		about: 'Projects riding on an open sea.',
		tile: 0.4,
		pixels: 3e6,
		body: SWELL,
		dials: [
			['kWaves', 'Wave height', 0, 220],
			['kGap', 'Gap between projects', 0, 300],
			['kRound', 'Corner roundness', 0, 500],
			['kFar', 'Reach of the light', 40, 250],
		],
	},
	{
		id: 6,
		name: 'Droplets',
		about: 'Each project held in a floating drop.',
		tile: 0.6,
		pixels: 2.4e6,
		body: DROPLETS,
		dials: [
			['kDrop', 'Drop size', 60, 130],
			['kWobble', 'Wobble', 0, 300],
			['kMelt', 'Joining on scroll', 0, 250],
			['kMoons', 'Small drops', 0, 300],
		],
	},
	{
		id: 7,
		name: 'Pour',
		about: 'The next project pours down over this one.',
		tile: 1,
		full: true,
		body: POUR,
		dials: [
			['kThick', 'Finger width', 40, 220],
			['kDrips', 'Drip length', 0, 200],
			['kEdge', 'Glass edge', 20, 250],
		],
	},
	{
		id: 8,
		name: 'Torrent',
		about: 'A turning column of falling water.',
		tile: 0.45,
		body: TORRENT,
		dials: [
			['kTube', 'Column width', 70, 130],
			['kWaves', 'Ripples', 0, 300],
			['kLean', 'Lean', 0, 300],
			['kTwist', 'Twist on scroll', 0, 300],
		],
	},
	{
		id: 9,
		name: 'Beneath',
		about: 'Looking up at the surface from below.',
		tile: 0.5,
		body: BENEATH,
		dials: [
			['kWindow', 'Window size', 70, 140],
			['kWaves', 'Waves', 0, 300],
			['kRays', 'Shafts of light', 0, 300],
		],
	},
	{
		id: 10,
		name: 'Whirlpool',
		about: 'Projects circling a drain.',
		tile: 0.45,
		body: WHIRLPOOL,
		dials: [
			['kDepth', 'Depth', 0, 200],
			['kWaves', 'Waves', 0, 300],
			['kTurn', 'Projects per turn', 3, 8, 4, ''],
		],
	},
	{
		id: 11,
		name: 'Fluted',
		about: 'Ribbed glass that relaxes over the project in front.',
		dry: true,
		tile: 0.6,
		body: FLUTED,
		dials: [
			['kFlute', 'Rib width', 30, 300],
			['kClear', 'Clearing in front', 0, 100],
			['kFlex', 'Flex on scroll', 0, 300],
		],
	},
	{
		id: 12,
		name: 'Crystal',
		about: 'Slabs of cut glass that turn, shatter and heal.',
		dry: true,
		tile: 0.55,
		body: CRYSTAL,
		dials: [
			['kBevel', 'Bevel', 0, 220],
			['kCut', 'Cut corners', 0, 300],
			['kTurning', 'Turning', 0, 180],
			['kShatter', 'Shatter on scroll', 0, 250],
			['kRainbow', 'Rainbow below', 0, 300],
		],
	},
	{
		id: 13,
		name: 'Mirage',
		about: 'The picture itself turns to liquid. Nothing but refraction.',
		tile: 1,
		full: true,
		body: MIRAGE,
		dials: [
			['kPull', 'Pull', 0, 300],
			['kSwirl', 'Swirl detail', 30, 250],
			['kHaze', 'Haze when still', 0, 800],
		],
	},
	{
		id: 14,
		name: 'Kaleidoscope',
		about: 'Mirrors that close in and spin as you scroll.',
		dry: true,
		tile: 0.55,
		body: KALEIDOSCOPE,
		dials: [
			['kMirrors', 'Points on the star', 3, 14, 6, ''],
			['kFold', 'Folding on scroll', 0, 100],
			['kSpin', 'Spin', 0, 300],
			['kEcho', 'Reflection brightness', 0, 250],
		],
	},
	{
		id: 15,
		name: 'Code rain',
		about: 'The site’s own rain, resolving into each project.',
		dry: true,
		tile: 0.56,
		tint: '#619eff',
		body: CODE_RAIN,
		dials: [
			['kGlyph', 'Letter size', 50, 250],
			['kRain', 'Rain brightness', 0, 250],
			['kFall', 'Fall speed', 0, 300],
			['kClear', 'Picture showing through', 0, 100],
		],
	},
	{
		id: 16,
		name: 'Corridor',
		about: 'Fly down a tunnel of code, through each project.',
		dry: true,
		tile: 0.6,
		tint: '#619eff',
		body: CORRIDOR,
		dials: [
			['kGlyph', 'Letter size', 50, 250],
			['kRain', 'Code brightness', 0, 250],
			['kFall', 'Code speed', 0, 300],
			['kWalls', 'Tunnel size', 70, 200],
			['kFog', 'Darkness ahead', 0, 300],
			['kLook', 'Follow the pointer', 0, 300],
		],
	},
	{
		id: 17,
		name: 'Slats',
		about: 'A wall of slats that turn over in a wave.',
		dry: true,
		tile: 1,
		full: true,
		body: SLATS,
		dials: [
			['kSlat', 'Slat width', 25, 400],
			['kWave', 'Wave across the wall', 0, 160],
			['kSway', 'Sway when still', 0, 600],
		],
	},
	{
		id: 18,
		name: 'Time lag',
		about: 'Rows of the picture that arrive late and snap back.',
		dry: true,
		tile: 0.62,
		body: TIME_LAG,
		dials: [
			['kStretch', 'Stretch', 0, 200],
			['kDelay', 'Delay', 20, 300],
			['kBands', 'Bands', 0, 300, 0],
			['kEcho', 'Echo above and below', 0, 300],
		],
	},
	{
		id: 19,
		name: 'Blocks',
		about: 'Thousands of pegs pushed out by the picture.',
		dry: true,
		tile: 0.56,
		pixels: 3e6,
		body: BLOCKS,
		dials: [
			['kPeg', 'Peg size', 50, 400],
			['kHeight', 'Height', 0, 250],
			['kWaves', 'Swell', 0, 400],
			['kAngle', 'Viewing angle', -200, 200],
			['kMosaic', 'Mosaic', 100, 200],
		],
	},
	{
		id: 20,
		name: 'Concertina',
		about: 'One long strip of paper, pleated like a map.',
		dry: true,
		tile: 0.58,
		body: CONCERTINA,
		dials: [
			['kFolds', 'Folds per project', 2, 12, 4, ''],
			['kPleat', 'Tightness', 0, 105],
			['kShade', 'Shadow', 0, 160],
			['kMargin', 'White margin', 0, 400],
		],
	},
	{
		id: 21,
		name: 'Black hole',
		about: 'A hole opens in the picture, winds it up and swallows it.',
		dry: true,
		tile: 1,
		full: true,
		body: BLACK_HOLE,
		dials: [
			['kHole', 'Hole size', 0, 250],
			['kSwirl', 'Winding', 0, 300],
			['kGlow', 'Ring of light', 0, 300],
		],
	},
	{
		id: 22,
		name: 'Tiny planet',
		about: 'The projects curl up into a small round world.',
		dry: true,
		tile: 1,
		full: true,
		body: PLANET,
		dials: [
			['kCurl', 'Curl', 0, 130],
			['kRoll', 'Roll', -300, 300],
		],
	},
	{
		id: 23,
		name: 'Rabbit hole',
		about: 'Every project hangs inside the one before it.',
		dry: true,
		tile: 1,
		full: true,
		body: RABBIT_HOLE,
		dials: [
			['kDepth', 'Zoom', 0, 250],
			['kTwist', 'Twist', -300, 300],
			['kRush', 'Rush', 0, 300],
		],
	},
	{
		id: 24,
		name: 'Hyperspace',
		about: 'Jump to light speed and drop out at the next project.',
		dry: true,
		tile: 0.6,
		body: HYPERSPACE,
		dials: [
			['kWarp', 'Stretch', 0, 250],
			['kStars', 'Stars', 0, 300],
		],
	},
	{
		id: 25,
		name: 'Hologram',
		about: 'Sheets of light that come apart as they turn.',
		dry: true,
		tile: 0.58,
		pixels: 3e6,
		body: HOLOGRAM,
		dials: [
			['kDepth', 'Thickness', 0, 300],
			['kBlue', 'Hologram colour', 0, 100],
			['kFault', 'Faults', 0, 300],
		],
	},
	{
		id: 26,
		name: 'Projector',
		about: 'Light comes through the pictures in beams, into a dusty room.',
		dry: true,
		tile: 0.54,
		pixels: 3e6,
		body: PROJECTOR,
		dials: [
			['kBeams', 'Beams', 0, 300],
			['kSwing', 'Swing on scroll', 0, 300],
		],
	},
	{
		id: 27,
		name: 'Neon',
		about: 'Only the outlines are left, drawn in light.',
		dry: true,
		tile: 1,
		full: true,
		body: NEON,
		dials: [
			['kLine', 'Line width', 40, 400],
			['kEcho', 'Echo', 0, 400],
		],
	},
	{
		id: 28,
		name: 'Burn',
		about: 'The print catches fire, with the next one underneath.',
		dry: true,
		tile: 1,
		full: true,
		body: BURN,
		dials: [
			['kRagged', 'Raggedness', 20, 300],
			['kChar', 'Scorching', 0, 300],
			['kEmber', 'Embers', 0, 250],
		],
	},
	{
		id: 29,
		name: 'Dust',
		about: 'The wind takes the picture, grain by grain.',
		dry: true,
		tile: 1,
		full: true,
		pixels: 3e6,
		body: DUST,
		dials: [
			['kGrain', 'Grain size', 40, 400],
			['kWind', 'Wind', 0, 250],
		],
	},
	{
		id: 30,
		name: 'Oil paint',
		about: 'Painted over, one dab at a time.',
		dry: true,
		tile: 1,
		full: true,
		pixels: 2.6e6,
		body: PAINT,
		dials: [
			['kDab', 'Brush size', 40, 250],
			['kThick', 'Thickness', 0, 300],
			['kClear', 'Sharp when still', 0, 100],
		],
	},
	{
		id: 31,
		name: 'Curtain',
		about: 'A heavy curtain that gathers and parts on the next project.',
		dry: true,
		tile: 1,
		full: true,
		body: CURTAIN,
		dials: [
			['kFolds', 'Number of folds', 30, 250],
			['kDeep', 'Depth of folds', 0, 130],
			['kSway', 'Swing', 0, 400],
		],
	},
	{
		id: 32,
		name: 'Page turn',
		about: 'A stack of prints, rolled over one at a time.',
		dry: true,
		tile: 0.66,
		body: PAGE_TURN,
		dials: [
			['kRoll', 'Roll size', 30, 300],
			['kSlant', 'Slant', -300, 300],
			['kGhost', 'Print showing through', 0, 400],
		],
	},
	{
		id: 33,
		name: 'Woven',
		about: 'Two projects on one loom, pulled through each other.',
		dry: true,
		tile: 1,
		full: true,
		body: WOVEN,
		dials: [
			['kThread', 'Thread width', 30, 400],
			['kPull', 'Pull', 0, 400],
			['kCloth', 'Cloth when still', 0, 400],
		],
	},
	{
		id: 34,
		name: 'Departures',
		about: 'A station board that clatters through letters to the next picture.',
		dry: true,
		tile: 1,
		full: true,
		body: DEPARTURES,
		dials: [
			['kFlap', 'Flap size', 50, 300],
			['kWave', 'Wave across the board', 0, 180],
			['kLetters', 'Letters', 0, 200],
			['kLines', 'Lines when still', 0, 300],
		],
	},
	{
		id: 35,
		name: 'TV wall',
		about: 'A bank of old televisions, changing channel.',
		dry: true,
		tile: 1,
		full: true,
		body: TV_WALL,
		dials: [
			['kSet', 'Screen size', 40, 220],
			['kTube', 'Bulge of the glass', 0, 300],
			['kScan', 'Scan lines', 0, 250],
			['kFuzz', 'Static', 0, 250],
		],
	},
	{
		id: 36,
		name: 'LED wall',
		about: 'Right up to the lamps of a stadium screen, and back out.',
		dry: true,
		tile: 1,
		full: true,
		body: LED_WALL,
		dials: [
			['kZoom', 'How close', 0, 140],
			['kLamp', 'Lamp size', 50, 300],
			['kTilt', 'Tilt', 0, 400],
			['kGlow', 'Lamp glow', 0, 300],
		],
	},
	{
		id: 37,
		name: 'Dial',
		about: 'Rings that spin out of line and click home.',
		dry: true,
		tile: 1,
		full: true,
		body: DIAL,
		dials: [
			['kRing', 'Ring width', 40, 300],
			['kTurns', 'Turns', 1, 3, 1, ''],
			['kStagger', 'One after another', 0, 200],
			['kGroove', 'Grooves when still', 0, 450],
		],
	},
	{
		id: 38,
		name: 'Datamosh',
		about: 'A broken video, dragged about by the next one.',
		dry: true,
		tile: 1,
		full: true,
		body: DATAMOSH,
		dials: [
			['kBlock', 'Block size', 40, 300],
			['kDrag', 'Drag', 0, 300],
			['kHang', 'Hanging columns', 0, 100],
			['kStale', 'Wrong colours', 0, 130],
		],
	},
	{
		id: 39,
		name: 'Line-up',
		about: 'Pieces and letters that only line up from one spot.',
		dry: true,
		tile: 1,
		full: true,
		body: LINE_UP,
		dials: [
			['kPiece', 'Piece size', 40, 300],
			['kDepth', 'Depth', 0, 250],
			['kLetters', 'Letters', 0, 100],
		],
	},
	{
		id: 40,
		name: 'Pulse',
		about: 'The picture on a hundred strings, plucked by scrolling.',
		dry: true,
		tile: 1,
		full: true,
		pixels: 3.4e6,
		body: PULSE,
		dials: [
			['kString', 'Spacing', 50, 250],
			['kJump', 'Jump', 0, 250],
			['kFill', 'Picture behind', 0, 300],
		],
	},
	{
		id: 41,
		name: 'Refined',
		about: 'Today’s band, finished properly.',
		dry: true,
		band: true,
		body: REFINED,
		dials: [
			['kGlow', 'Light on the wall', 0, 300],
		],
	},
	{
		id: 42,
		name: 'Bulge',
		about: 'The Profile bulge, on the ribbon.',
		dry: true,
		band: true,
		body: BULGE,
		dials: [
			['kBulge', 'Bulge', 0, 150],
			['kReach', 'Width of the bulge', 40, 250],
			['kTouch', 'Lift under the pointer', 0, 300],
			['kShade', 'Shading', 0, 250],
		],
	},
	{
		id: 43,
		name: 'Step forward',
		about: 'The front project comes off the band; the rest fall out of focus.',
		dry: true,
		band: true,
		tile: 1.16,
		body: STEP_FORWARD,
		dials: [
			['kLift', 'How far forward', 0, 250],
			['kFocus', 'Blur behind', 0, 120],
		],
	},
	{
		id: 44,
		name: 'Polished floor',
		about: 'The band stands on wet black stone.',
		dry: true,
		band: true,
		layout: { vertical: 0, stacked: 0 },
		body: FLOOR,
		dials: [
			['kMirror', 'Reflection', 0, 130],
			['kRough', 'Softness', 0, 400],
			['kWet', 'Water', 0, 500],
		],
	},
	{
		id: 45,
		name: 'Film',
		about: 'A strip of cinema film with a lamp behind it.',
		dry: true,
		band: true,
		layout: { stacked: 0 },
		body: FILM,
		dials: [
			['kLeak', 'Light leaks', 0, 300],
			['kGrain', 'Grain and scratches', 0, 400],
			['kFlick', 'Flicker', 0, 250],
			['kShake', 'Shake', 0, 400],
		],
	},
	{
		id: 46,
		name: 'Glass band',
		about: 'One long bar of curved glass.',
		dry: true,
		band: true,
		body: GLASS_BAND,
		dials: [
			['kEdge', 'Thickness of the edge', 0, 300],
			['kStreak', 'Running light', 0, 400],
		],
	},
	{
		id: 47,
		name: 'Silk',
		about: 'The band is cloth, and ripples when you pull it.',
		dry: true,
		band: true,
		body: SILK,
		dials: [
			['kWind', 'Ripples on scroll', 0, 200],
			['kDrift', 'Drift at the ends', 0, 250],
			['kWaves', 'Number of waves', 40, 220],
			['kFolds', 'Depth of folds', 0, 220],
		],
	},
	{
		id: 48,
		name: 'Spotlight',
		about: 'Full width in front, the rest closed up like books.',
		dry: true,
		band: true,
		tile: 1,
		body: SPOTLIGHT,
		dials: [
			['kSpine', 'Width of the others', 40, 420],
			['kStagger', 'Shorter at the sides', 0, 300],
			['kSpineShade', 'Rounding', 0, 180],
		],
	},
	{
		id: 49,
		name: 'Echo',
		about: 'More bands behind, further off, running the other way.',
		dry: true,
		band: true,
		layout: { stacked: 0 },
		body: ECHO,
		dials: [
			['kEcho', 'Bands behind', 0, 230],
			['kSoft', 'Out of focus', 0, 120],
			['kApart', 'Distance', 50, 200],
			['kParallax', 'Follow the pointer', 0, 400],
		],
	},
	{
		id: 50,
		name: 'Code band',
		about: 'Clear in front, and the site’s own code as it curves away.',
		dry: true,
		band: true,
		tint: '#619eff',
		body: CODE_BAND,
		dials: [
			['kGlyph', 'Letter size', 60, 250],
			['kFront', 'Clear in front', 0, 250],
			['kRain', 'Rain brightness', 0, 250],
			['kFall', 'Fall speed', 0, 300],
		],
	},
	// 51 on: all of them the live band, and none with raindrops while scrolling
	...[BAND_MIXES, BAND_SIDES, BAND_CODE, BAND_ROOMS, BAND_FORMS].flat().map(option => ({ band: true, dry: true, ...option })),
].map(option => {
	const own = option.band ? [...option.dials, ...LIQUID_BAND_DIALS] : option.dials;
	// Declares the option's dials ahead of its shader
	const dials = own.map(([key]) => `uniform float ${key};`).join('\n');
	return { ...option, dials: own, fragment: LIQUID_HEAD + dials + (option.band ? LIQUID_BAND : '') + option.body + LIQUID_FOOT };
});

// Headings in the pane's list, by the first option under each
const LIQUID_GROUPS = {
	1: 'Liquid glass and water',
	11: 'Bent light',
	15: 'Matrix',
	17: 'New ideas',
	21: 'Wild',
	41: 'Today’s band, improved',
	51: 'Code, echo and floor, mixed',
	56: 'Glass sides of the browser',
	68: 'Band and code',
	75: 'Band and depth',
	83: 'Band and reflections',
	89: 'Band, reshaped',
	95: 'Band, light and print',
};

// Settings every option shares; the pane shows the ones its shader uses. Reaction and movement act before the shader.
const LIQUID_SHARED = [
	['kSize', 'Size', 60, 160],
	['kBend', 'Refraction', 0, 300],
	['kSplit', 'Colour split', 0, 500],
	['kShine', 'Shine', 0, 300],
	['kRipple', 'Pointer ripples', 0, 300, 0],
	['kReact', 'Reaction to scrolling', 0, 250],
	['kFlow', 'Movement when still', 0, 300],
];
const LIQUID_TINT = '#9ec7ff';

// Pane
// ------------
// Picks the option and tunes it. What you change is kept in this browser, per option; Reset puts the option back.
class LiquidPane {
	static STORAGE_KEY = 'ribbon-option-settings';
	static OPEN_KEY = 'ribbon-option-pane';

	constructor(liquid) {
		this.liquid = liquid;
		this.saved = this.read(LiquidPane.STORAGE_KEY) || {};
		const style = document.createElement('style');
		style.textContent = LIQUID_PANE_CSS;
		document.head.append(style);

		this.root = document.createElement('aside');
		this.root.className = 'liquid-pane';
		this.root.setAttribute('aria-label', 'Ribbon options');
		this.root.innerHTML = `
			<div class="liquid-bar">
				<button type="button" data-step="-1" aria-label="Previous option" title="Previous option ( [ )">‹</button>
				<select aria-label="Ribbon option"><option value="0">Today’s ribbon</option></select>
				<button type="button" data-step="1" aria-label="Next option" title="Next option ( ] )">›</button>
				<button type="button" class="liquid-toggle" aria-controls="liquid-body">Settings</button>
			</div>
			<div class="liquid-body" id="liquid-body">
				<p class="panel-copy"></p>
				<div class="liquid-dials"></div>
				<div class="panel-actions"><button type="button" data-reset>Reset to default <span>↺</span></button><button type="button" data-copy>Copy settings</button></div>
				<p class="upload-note" role="status"></p>
			</div>`;
		const find = selector => this.root.querySelector(selector);
		this.menu = find('select');
		this.body = find('.liquid-body');
		this.about = find('.panel-copy');
		this.dials = find('.liquid-dials');
		this.status = find('.upload-note');
		this.toggle = find('.liquid-toggle');
		let group;
		for (const { id, name } of LIQUID_OPTIONS) {
			if (LIQUID_GROUPS[id]) {
				group = document.createElement('optgroup');
				group.label = LIQUID_GROUPS[id];
				this.menu.append(group);
			}
			group.append(new Option(`${id}  ${name}`, id));
		}

		this.menu.onchange = () => liquid.select(Number(this.menu.value));
		for (const button of this.root.querySelectorAll('[data-step]'))
			button.onclick = () => this.step(Number(button.dataset.step));
		this.toggle.onclick = () => this.open(this.body.hidden);
		find('[data-reset]').onclick = () => {
			delete this.saved[liquid.option.id];
			this.write(LiquidPane.STORAGE_KEY, this.saved);
			liquid.restyle();
			this.show(liquid.option);
			this.status.textContent = 'Back to the default.';
		};
		find('[data-copy]').onclick = () => this.copy();
		window.addEventListener('keydown', event => {
			if (event.metaKey || event.ctrlKey || event.altKey || /INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) return;
			if (event.key === '[') this.step(-1);
			if (event.key === ']') this.step(1);
			if (event.key === 'h') this.root.hidden = !this.root.hidden;
		});
		document.body.append(this.root);
		// Open to begin with, except on a phone, where it would cover the ribbon
		this.open(this.read(LiquidPane.OPEN_KEY) ?? innerWidth >= 768);
	}

	// Private windows can refuse storage; the pane still works, it just forgets
	read(key) {
		try {
			return JSON.parse(localStorage.getItem(key));
		} catch {
			return null;
		}
	}
	write(key, value) {
		try {
			localStorage.setItem(key, JSON.stringify(value));
		} catch {}
	}

	open(open) {
		this.body.hidden = !open;
		this.toggle.setAttribute('aria-expanded', String(open));
		this.write(LiquidPane.OPEN_KEY, open);
	}

	step(by) {
		const total = LIQUID_OPTIONS.length + 1;
		this.liquid.select(((this.liquid.option?.id ?? 0) + by + total) % total);
	}

	// The dials an option has: its own, then the shared ones its shader makes use of
	list(option) {
		const { uniforms } = this.liquid.programs.get(option.id);
		const used = {
			kReact: /uSpeed|uVelocity|uSlosh|loosen\(/.test(option.body),
			kFlow: /uTime|coded\(|rain\(/.test(option.body),
			kRipple: /stirred|kRipple|here\(|LOOK/.test(option.body),
			kSize: true,
		};
		const shared = LIQUID_SHARED.filter(([key]) => used[key] ?? uniforms[key]).map(([key, label, low, ...rest]) =>
			// Zooming a full-screen project out would show past its edges
			[key, label, key === 'kSize' && option.full ? 100 : low, ...rest]
		);
		const shown = [...option.dials, ...shared].filter(([key]) => !option.without?.includes(key));
		return shown.map(([key, label, low, high, usual = 100, unit = '%']) => {
			const standard = option.defaults?.[key] ?? usual;
			const kept = this.saved[option.id]?.[key];
			const value = Number.isFinite(kept) ? Math.max(low, Math.min(high, kept)) : standard;
			return { key, label, low, high, standard, unit, value };
		});
	}

	tint(option) {
		const kept = this.saved[option.id]?.kTint;
		return /^#[0-9a-f]{6}$/i.test(kept) ? kept : option.tint || LIQUID_TINT;
	}

	// The settings as numbers for the shader. Shared ones the option does not show stay as designed.
	look(option) {
		const look = Object.fromEntries([...option.dials, ...LIQUID_SHARED].map(([key]) => [key, 1]));
		for (const { key, value, unit } of this.list(option)) look[key] = unit === '%' ? value / 100 : value;
		look.kTint = [1, 3, 5].map(at => parseInt(this.tint(option).slice(at, at + 2), 16) / 255);
		return look;
	}

	set(key, value, standard) {
		const { option } = this.liquid;
		const own = { ...this.saved[option.id], [key]: value };
		if (value === standard) delete own[key];
		this.saved[option.id] = own;
		this.write(LiquidPane.STORAGE_KEY, this.saved);
		this.status.textContent = '';
		this.liquid.restyle();
	}

	// Fills the pane with an option's dials
	show(option) {
		this.menu.value = String(option?.id ?? 0);
		this.root.dataset.today = String(!option);
		this.status.textContent = '';
		this.dials.replaceChildren();
		if (!option) return;
		this.about.textContent = option.about;
		for (const { key, label, low, high, standard, unit, value } of this.list(option)) {
			const row = document.createElement('div');
			row.className = 'control';
			row.innerHTML = `<div class="control-top"><label for="liquid-${key}">${label}</label><output for="liquid-${key}">${value}${unit}</output></div><input id="liquid-${key}" type="range" min="${low}" max="${high}" value="${value}">`;
			const input = row.querySelector('input');
			input.oninput = () => {
				row.querySelector('output').textContent = input.value + unit;
				this.set(key, Number(input.value), standard);
			};
			this.dials.append(row);
		}
		if (!this.liquid.programs.get(option.id).uniforms.kTint) return;
		const row = document.createElement('label');
		row.className = 'switch-row';
		row.innerHTML = `Light colour<input type="color" value="${this.tint(option)}">`;
		row.querySelector('input').oninput = event =>
			this.set('kTint', event.target.value, option.tint || LIQUID_TINT);
		this.dials.append(row);
	}

	async copy() {
		const { option } = this.liquid;
		const values = Object.fromEntries(this.list(option).map(({ label, value, unit }) => [label, value + unit]));
		if (this.liquid.programs.get(option.id).uniforms.kTint) values['Light colour'] = this.tint(option);
		try {
			await navigator.clipboard.writeText(`${option.id} ${option.name} ${JSON.stringify(values, null, 2)}`);
			this.status.textContent = 'Copied. Paste them to Claude to make them the defaults.';
		} catch {
			this.status.textContent = 'Could not copy. Your settings are still saved in this browser.';
		}
	}
}

const LIQUID_PANE_CSS = `
	.liquid-pane {
		position: fixed;
		z-index: 9;
		top: 120px;
		right: var(--page-inset);
		width: min(268px, 100vw - 2 * var(--page-inset));
		max-height: calc(100dvh - 240px);
		display: flex;
		flex-direction: column;
		border: 1px solid #343434;
		border-radius: 13px;
		background: rgba(22, 22, 22, .9);
		backdrop-filter: blur(24px);
		font-size: 11px;
		color: #fff;
	}
	.liquid-pane[hidden], .liquid-body[hidden] { display: none; }
	.liquid-bar { display: flex; align-items: center; gap: 2px; padding: 6px; }
	.liquid-bar button, .liquid-bar select {
		height: 32px;
		border: 0;
		border-radius: 8px;
		background: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	.liquid-bar button { flex: none; min-width: 28px; font-size: 15px; }
	.liquid-bar .liquid-toggle { padding: 0 10px; font-size: 11px; color: #b4b4b4; }
	.liquid-bar .liquid-toggle[aria-expanded='true'] { background: #303030; color: #fff; }
	.liquid-bar select { flex: 1; min-width: 0; padding: 0 6px; font-weight: 500; appearance: none; text-align: center; }
	.liquid-bar :is(button, select):hover { background: #303030; }
	.liquid-bar :is(button, select):focus-visible, .liquid-body :is(button, input):focus-visible { outline: 2px solid #eaff00; outline-offset: 2px; }
	.liquid-body { padding: 8px 18px 18px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; border-top: 1px solid #333; }
	.liquid-body .panel-copy { margin: 8px 0 18px; line-height: 1.4; }
	.liquid-body .control { margin-bottom: 16px; }
	.liquid-body .switch-row { padding: 12px 0; cursor: pointer; }
	.liquid-body input[type='color'] { width: 36px; height: 22px; padding: 0; border: 1px solid #3b3b3b; border-radius: 6px; background: none; cursor: pointer; }
	.liquid-body .panel-actions { margin-top: 4px; }
	.liquid-body .upload-note { min-height: 12px; }
	.liquid-pane[data-today='true'] :is(.liquid-toggle, .liquid-body) { display: none; }
	@media (width < 768px) {
		.liquid-pane { top: 88px; max-height: 46dvh; }
		.liquid-bar button { min-width: 40px; height: 40px; }
	}
	@media (pointer: coarse) {
		.liquid-body input[type='range'] { height: 6px; }
		.liquid-body input[type='range']::-webkit-slider-thumb { width: 22px; height: 22px; }
	}
`;
