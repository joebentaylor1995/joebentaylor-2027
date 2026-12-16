// Imports
// ------------
import { profile, siteUrl } from '@/config';
import type { SiteSettings } from '@/data/site';

// Constants
// ------------
// NOTE • schema.org JSON-LD linking the person, his business and the site, so
// search engines and answer engines can build a knowledge panel and cite him
// correctly. Every fact comes from Sanity's Global settings (falling back to
// `profile` in src/config.ts).
const personId = `${siteUrl}/#person`;
const businessId = `${siteUrl}/#business`;
const websiteId = `${siteUrl}/#website`;
const profilePageId = `${siteUrl}/#profilepage`;
// NOTE • The company's public register entry — the business's own proof of
// identity, kept apart from Joe's personal profiles so the two never blur
const COMPANIES_HOUSE_URL = 'https://find-and-update.company-information.service.gov.uk/company';

// Helpers
// ------------
// The linked entities (person, business, website, profile page), cross-referenced by @id
const buildGraph = (settings: SiteSettings, awards: string[]) => {
	// NOTE • Every profile that is unmistakably him, once each — the social links plus the
	// third-party profiles in `profile.identityLinks`
	const sameAs = [...new Set([...settings.socials.map(({ url }) => url), ...profile.identityLinks])];
	const image = profile.portrait ? new URL(profile.portrait, siteUrl).href : null;

	return {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'Person',
				'@id': personId,
				name: settings.name,
				alternateName: profile.alternateNames,
				url: siteUrl,
				mainEntityOfPage: { '@id': profilePageId },
				...(image && { image }),
				email: `mailto:${settings.email}`,
				jobTitle: settings.jobTitle,
				description: settings.description,
				address: {
					'@type': 'PostalAddress',
					addressLocality: settings.location.locality,
					addressRegion: settings.location.region,
					addressCountry: settings.location.country,
				},
				worksFor: { '@id': businessId },
				knowsAbout: settings.knowsAbout,
				...(awards.length > 0 && { award: awards }),
				subjectOf: profile.press.map(({ headline, url, publisher }) => ({
					'@type': 'Article',
					headline,
					url,
					publisher: { '@type': 'Organization', name: publisher },
				})),
				sameAs,
			},
			{
				'@type': 'ProfessionalService',
				'@id': businessId,
				name: settings.businessName,
				legalName: settings.businessName,
				url: siteUrl,
				email: settings.email,
				logo: `${siteUrl}/web-app-manifest-512x512.png`,
				founder: { '@id': personId },
				identifier: {
					'@type': 'PropertyValue',
					propertyID: 'Companies House company number',
					value: settings.companyNumber,
				},
				address: {
					'@type': 'PostalAddress',
					addressLocality: settings.location.locality,
					addressRegion: settings.location.region,
					addressCountry: settings.location.country,
				},
				areaServed: 'Worldwide',
				sameAs: [`${COMPANIES_HOUSE_URL}/${settings.companyNumber}`],
			},
			{
				'@type': 'WebSite',
				'@id': websiteId,
				name: settings.name,
				alternateName: settings.shortName,
				url: siteUrl,
				inLanguage: 'en-GB',
				description: settings.description,
				publisher: { '@id': businessId },
				about: { '@id': personId },
			},
			// NOTE • Marks the home page as the page about him — the “entity home”
			// a knowledge panel is anchored to
			{
				'@type': 'ProfilePage',
				'@id': profilePageId,
				url: siteUrl,
				name: settings.name,
				inLanguage: 'en-GB',
				isPartOf: { '@id': websiteId },
				mainEntity: { '@id': personId },
			},
		],
	};
};

// NOTE • `<` is escaped so the JSON can never close the script tag early
const toJson = (settings: SiteSettings, awards: string[]) =>
	JSON.stringify(buildGraph(settings, awards)).replace(/</g, '\\u003c');

// Component
// ------------
const StructuredData = ({ settings, awards }: { settings: SiteSettings; awards: string[] }) => (
	// biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD serialised by JSON.stringify with `<` escaped — can't break out of the tag
	<script type='application/ld+json' dangerouslySetInnerHTML={{ __html: toJson(settings, awards) }} />
);

// Exports
// ------------
StructuredData.displayName = 'StructuredData';
export default StructuredData;
