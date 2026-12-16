// Site Configuration
// ------------
// NOTE • The canonical site URL — single source for metadataBase (SEO),
// sitemap.xml and robots.txt. The fallback is the live domain, so production
// still works if NEXT_PUBLIC_SITE_URL is unset.
export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://joebentaylor.co.uk').replace(/\/+$/, '');

// NOTE • Only production is indexed — Netlify sets CONTEXT to deploy-preview /
// branch-deploy elsewhere, keeping staging URLs out of search results.
export const isIndexable = !process.env.CONTEXT || process.env.CONTEXT === 'production';

// Profile
// ------------
// NOTE • Who the site is about — the single source for page metadata, the
// JSON-LD structured data, the share card and llms.txt. Facts mirror the
// /llms page (src/components/LegalPage/content/llms.ts); keep them in step.
export const profile = {
	name: 'Joe Ben Taylor',
	shortName: 'JBT',
	// NOTE • Other names he is credited under elsewhere (CSSDA lists “Joe Taylor”),
	// so search engines can tie those mentions back to the one person
	alternateNames: ['Joe Taylor', 'JoeBenTaylor'],
	// NOTE • A clear, front-facing headshot under /public (ideally square, 1200px+).
	// Left null until one exists — a knowledge panel photo needs a recognisable face
	portrait: null as string | null,
	tagline: 'Designer, Developer, Storyteller',
	jobTitle: 'Independent Designer & Developer',
	description:
		'Joe Ben Taylor is an independent designer and developer in Doncaster, UK, crafting cinematic, motion-led brand identities and websites — from strategy to launch.',
	email: 'hey@joebentaylor.co.uk',
	locale: 'en_GB',
	location: { locality: 'Doncaster', region: 'South Yorkshire', country: 'GB' },
	business: { name: 'JoeBenTaylor Ltd', companyNumber: '12440735' },
	sameAs: [
		'https://www.linkedin.com/in/joebentaylor/',
		'https://dribbble.com/joebentaylor',
		'https://github.com/joebentaylor1995',
	],
	// NOTE • Third-party profiles that confirm who he is but aren't shown as
	// social links — added to the JSON-LD `sameAs` beside the socials
	identityLinks: ['https://www.cssdesignawards.com/judges/joe-taylor/1893/'],
	// NOTE • Independent coverage, published as `subjectOf` — the corroboration
	// search engines look for before treating a person as a known entity
	press: [
		{
			headline: 'The Never-Ending Story: Building a Seamless Infinite Scroll Experience with GSAP & Lenis',
			url: 'https://tympanus.net/codrops/2026/05/28/the-never-ending-story-building-a-seamless-infinite-scroll-experience-with-gsap-lenis/',
			publisher: 'Codrops',
		},
	],
	knowsAbout: [
		'Brand identity',
		'Brand strategy',
		'Website design',
		'User experience',
		'Motion design',
		'Front-end development',
		'Next.js',
		'React',
		'TypeScript',
		'GSAP',
		'WebGL',
		'Headless CMS',
	],
} as const;
