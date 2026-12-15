// Imports
// ------------
import type { MetadataRoute } from 'next';
import { isIndexable, siteUrl } from '@/config';

// Constants
// ------------
// NOTE • Served at /robots.txt. Non-production deploys are blocked from
// indexing (see isIndexable in src/config.ts).
const AI_TRAINING_CRAWLERS = [
	'GPTBot',
	'ClaudeBot',
	'Google-Extended',
	'Applebot-Extended',
	'CCBot',
	'meta-externalagent',
	'Bytespider',
];

// Route
// ------------
const robots = (): MetadataRoute.Robots => {
	if (!isIndexable) {
		return {
			rules: { userAgent: '*', disallow: '/' },
		};
	}

	// NOTE • Mirrors the "Crawler access" section of /llms — search and AI
	// answer engines are welcome, model-training crawlers are not. Keep the
	// two in step (src/components/LegalPage/content/llms.ts).
	return {
		rules: [
			{ userAgent: '*', allow: '/' },
			{ userAgent: AI_TRAINING_CRAWLERS, disallow: '/' },
		],
		sitemap: `${siteUrl}/sitemap.xml`,
	};
};

// Exports
// ------------
export default robots;
