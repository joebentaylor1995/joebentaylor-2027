// Property Documentation
// ------------

// NOTE • Builds the driving game behind the 404 page (games/fetch) into public/fetch:
//   games/fetch/src/*.js     → public/fetch/js/        bundled with only the parts of three.js it uses
//   games/fetch/index.html   → public/fetch/index.html with its styles and start-up script inlined
//   src/theme/fonts          → public/fetch/fonts/     the site's own files, so they're kept once
// Models, pictures and sounds are already packed in public/fetch/assets. Each one's size and a short hash
// go into the bundle: the size drives the loading bar, the hash goes on the URL so it can be cached for good.
// Runs before dev/build; what it writes is ignored by git. `--hooks` keeps the handles that tests drive the
// game with — never ship that build. See games/fetch/README.md.

// Imports
// ------------
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { toMediaUrl } from '../src/utils/mediaUrl';

// Constants
// ------------
const ROOT = path.resolve(import.meta.dir, '..');
const SOURCE = path.join(ROOT, 'games/fetch');
const TARGET = path.join(ROOT, 'public/fetch');
const HAS_HOOKS = process.argv.includes('--hooks');
const HASH_LENGTH = 8;

const FONTS = {
	'neue-book': 'pp-neue-montreal/book',
	'neue-medium': 'pp-neue-montreal/medium',
	sequel: 'sequel/65',
};

// NOTE • Licensed tracks, so they live in Sanity (and are served by the media Worker), not in this public
// repo. No document references them: don't delete them when clearing unused assets in the Studio.
const SONGS = [
	['178bed937149900ff0ed73371751c422582f481a', 'Locked In'],
	['72438557183ad08875194e8e65e12e021a18ee00', 'New Year, New Me (Remix)'],
	['7a78bbb5f73848091b84a059c6f046c18ef7e4e5', 'UberEats'],
	['7d915c6324e96a260c95bb3b2ac1508cfbcd498f', 'Goodbye'],
].map(([hash, title]) => [toMediaUrl(`https://cdn.sanity.io/files/lsgdcp1a/production/${hash}.mp3`), title]);

// NOTE • three's published builds are one closed file each. Its source modules shake down to what is imported
const THREE_SOURCE: Record<string, string> = {
	three: 'three/src/Three.WebGPU.js',
	'three/webgpu': 'three/src/Three.WebGPU.js',
	'three/tsl': 'three/src/Three.TSL.js',
};
const threeFromSource: Bun.BunPlugin = {
	name: 'three-from-source',
	setup(build) {
		build.onResolve({ filter: /^three(\/webgpu|\/tsl)?$/ }, ({ path: id }) => ({
			path: Bun.resolveSync(THREE_SOURCE[id], ROOT),
		}));
	},
};

// Helpers
// ------------
const shortHash = (bytes: Uint8Array) => new Bun.CryptoHasher('sha1').update(bytes).digest('hex').slice(0, HASH_LENGTH);

const listAssets = () => {
	const folder = path.join(TARGET, 'assets');
	const names = readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter(entry => entry.isFile())
		.map(entry => path.relative(folder, path.join(entry.parentPath, entry.name)).replaceAll(path.sep, '/'))
		.sort();

	return Object.fromEntries(
		names.map(name => {
			const bytes = readFileSync(path.join(folder, name));
			return [name, [bytes.length, shortHash(bytes)] as const];
		})
	);
};

const bundle = async (entry: string, define: Record<string, unknown>, options: Partial<Bun.BuildConfig> = {}) => {
	const result = await Bun.build({
		entrypoints: [path.join(SOURCE, entry)],
		target: 'browser',
		minify: true,
		define: Object.fromEntries(Object.entries(define).map(([key, value]) => [key, JSON.stringify(value)])),
		plugins: [threeFromSource],
		...options,
	});
	if (!result.success) throw new AggregateError(result.logs, `Could not bundle ${entry}`);
	return result.outputs;
};

// A script on its own file, by its hashed name
const buildScript = async (entry: string, define: Record<string, unknown>) => {
	const outputs = await bundle(entry, define, {
		outdir: path.join(TARGET, 'js'),
		splitting: true,
		naming: '[name]-[hash].[ext]',
	});
	const start = outputs.find(output => output.kind === 'entry-point');
	if (!start) throw new Error(`${entry} has no entry point`);
	return `js/${path.basename(start.path)}`;
};

// A file that goes straight into the page. Its fonts are addressed from there, so their URLs are left alone
const inline = async (entry: string, define: Record<string, unknown> = {}) =>
	(await bundle(entry, define, { external: ['fonts/*'] }))[0].text();

// Run
// ------------
rmSync(path.join(TARGET, 'js'), { recursive: true, force: true });
mkdirSync(path.join(TARGET, 'fonts'), { recursive: true });
for (const [name, file] of Object.entries(FONTS))
	cpSync(path.join(ROOT, 'src/theme/fonts', `${file}.woff2`), path.join(TARGET, 'fonts', `${name}.woff2`));

const assets = listAssets();
const pictures = Object.fromEntries(
	Object.entries(assets)
		.filter(([name]) => name.startsWith('rain/'))
		.map(([name, [, hash]]) => [path.basename(name, '.avif'), `assets/${name}?v=${hash}`])
);
const scripts = {
	main: await buildScript('src/main.js', { FILES: assets, __HOOKS__: HAS_HOOKS }),
	rain: await buildScript('src/rain.js', {}),
};
const boot = await inline('src/boot.js', { PICTURES: pictures, SCRIPTS: scripts, SONGS, __HOOKS__: HAS_HOOKS });
const styles = await inline('style.css');

// NOTE • Replacer functions, so a $ in the code isn't read as a replacement pattern
const page = readFileSync(path.join(SOURCE, 'index.html'), 'utf8')
	.replace('<link rel="stylesheet" href="style.css">', () => `<style>${styles.trim()}</style>`)
	.replace('<script src="src/boot.js"></script>', () => `<script>${boot.trim()}</script>`);
writeFileSync(path.join(TARGET, 'index.html'), page);

console.log(`Built the 404 game${HAS_HOOKS ? ' with test hooks' : ''}`);
