// Structured Data Test
// ------------
// NOTE • Protects the JSON-LD a Google knowledge panel is built from: the home
// page names Joe as its main entity, lists the profiles and awards that prove
// who he is, and keeps the company's identity separate from his own.

// Imports
// ------------
import { expect, test } from '@playwright/test';

// Types
// ------------
type Node = Record<string, unknown> & { '@type': string; '@id': string };

// Tests
// ------------
test('JSON-LD anchors the person to the home page with profiles and awards', async ({ request }) => {
	const html = await (await request.get('/')).text();
	const json = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)?.[1];
	expect(json).toBeTruthy();

	const graph: Node[] = JSON.parse(json ?? '{}')['@graph'];
	const byType = (type: string) => graph.find(node => node['@type'] === type) ?? ({} as Node);
	const list = (value: unknown) => (Array.isArray(value) ? (value as string[]) : []);
	const person = byType('Person');
	const business = byType('ProfessionalService');
	const profilePage = byType('ProfilePage');

	// The home page is the page about him
	expect(profilePage.mainEntity).toEqual({ '@id': person['@id'] });
	expect(person.mainEntityOfPage).toEqual({ '@id': profilePage['@id'] });

	// Who he is, and the proof
	expect(person.name).toBe('Joe Ben Taylor');
	expect(list(person.sameAs).length).toBeGreaterThan(0);
	expect(list(person.award).length).toBeGreaterThan(0);
	expect(list(person.subjectOf).length).toBeGreaterThan(0);

	// The company points at its own register entry, never at his personal profiles
	expect(list(business.sameAs).length).toBeGreaterThan(0);
	for (const url of list(business.sameAs)) expect(person.sameAs).not.toContain(url);
});
