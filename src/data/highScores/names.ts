// High Scores — names
// ------------

// Imports
// ------------
import { DataSet, englishDataset, englishRecommendedTransformers, pattern, RegExpMatcher } from 'obscenity';

// Constants
// ------------
const MAX_LENGTH = 10;

// NOTE • The library's English list sees through swapped letters and numbers (5H1T). It misses a few that
// matter here, and refuses some innocent words: Penistone and Scunthorpe are both just down the road
const words = new DataSet<{ originalWord: string }>()
	.addAll(englishDataset)
	.addPhrase(phrase => phrase.addPattern(pattern`cunt`).addWhitelistedTerm('scunthorpe'))
	.addPhrase(phrase => phrase.addPattern(pattern`hitler`))
	.addPhrase(phrase => phrase.addPattern(pattern`|nazi`))
	.addPhrase(phrase => phrase.addPattern(pattern`|paki|`))
	.addPhrase(phrase => phrase.addPattern(pattern`|tosser`))
	.addPhrase(phrase =>
		phrase.addWhitelistedTerm('penistone').addWhitelistedTerm('cockpit').addWhitelistedTerm('pussycat')
	);
const rude = new RegExpMatcher({ ...words.build(), ...englishRecommendedTransformers });
// The matcher folds repeated letters together, so this one is checked as it is
const REPEATED = 'KKK';

// Exports
// ------------
// Arcade style: capitals, numbers and single spaces, ten at most. The game shows the same as you type
export const cleanName = (name: string) =>
	name
		.toUpperCase()
		.replace(/[^A-Z0-9 ]/g, '')
		.replace(/ +/g, ' ')
		.trim()
		.slice(0, MAX_LENGTH)
		.trim();

// Also checked with the spaces taken out, so they can't be used to break a word up
export const isAllowedName = (name: string) =>
	name.length > 0 &&
	[name, name.replaceAll(' ', '')].every(spelling => !rude.hasMatch(spelling) && !spelling.includes(REPEATED));
