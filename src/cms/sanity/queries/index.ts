// GROQ Queries
// ------------
// NOTE • Singletons are fetched by their fixed document IDs (see
// sanity/structure.ts). Content model: docs/Sanity/ContentModel.md

// Imports
// ------------
import { defineQuery } from 'next-sanity';
import { GALLERY_IMAGE, MEDIA, REVIEW, RIBBON_PROJECT, SEO, TOOLKIT, VIDEO_SOURCES } from './fragments';

// Exports
// ------------
export const GET_GLOBAL = defineQuery(`
	*[_id == "settings"][0]{
		name,
		shortName,
		tagline,
		jobTitle,
		description,
		knowsAbout,
		"seo": seo${SEO},
		email,
		bookingLink,
		location,
		"socials": socials[]{ platform, url },
		businessName,
		companyNumber,
		"resumeUrl": resume.asset->url
	}
`);

export const GET_HOME = defineQuery(`
	*[_id == "homePage"][0]{
		heading,
		description,
		"logos": clientLogos[defined(logo.asset)]{
			name,
			"image": logo.asset->url,
			"width": logo.asset->metadata.dimensions.width,
			"height": logo.asset->metadata.dimensions.height
		},
		"seo": seo${SEO}
	}
`);

export const GET_PROFILE_PANEL = defineQuery(`
	*[_id == "profilePanel"][0]{
		introEyebrow,
		titleLines,
		introduction,
		about,
		"aboutImages": aboutImages[defined(asset)]{ "src": asset->url, "alt": coalesce(alt, ""), hotspot },
		"designToolkit": designToolkit${TOOLKIT},
		"developmentToolkit": developmentToolkit${TOOLKIT},
		keyboards{ title, count },
		featuredOn{ eyebrow, title, linkLabel, url, "video": video.asset->url, "videoSources": ${VIDEO_SOURCES('video')} },
		cssda{ title, linkLabel, url, "image": image.asset->url, "alt": image.alt },
		"awards": awards[defined(asset)]{ "src": asset->url, "alt": coalesce(alt, ""), hotspot },
		"servicesIntro": servicesIntro[].children[]{ text, "highlight": "highlight" in coalesce(marks, []) },
		"services": services[]{ title, "image": image.asset->url },
		recognitionIntro,
		recognitionOutro,
		"reviews": reviews[]->${REVIEW}
	}
`);

export const GET_PROJECTS_PAGE = defineQuery(`
	*[_id == "projectsPage"][0]{
		// NOTE • The ribbon only shows case studies, even if a featured project is
		// later switched to listing-only; the grid takes any project
		"featured": featured[@->hasCaseStudy == true]->${RIBBON_PROJECT},
		"all": allProjects[]->${RIBBON_PROJECT},
		// NOTE • Every other project (listing-only included), newest first — so a
		// newly published project lands in the grid without being added by hand
		"others": *[
			_type == "project"
			&& !(_id in coalesce(^.featured[]._ref, []))
			&& !(_id in coalesce(^.allProjects[]._ref, []))
		] | order(_createdAt desc)${RIBBON_PROJECT},
		"seo": seo${SEO}
	}
`);

// NOTE • Every award across every project, for the JSON-LD Person's `award` list.
// organisation is the legacy free-text field, read until migrations/awards-to-organisations has run
export const GET_AWARDS = defineQuery(`
	*[_type == "project" && defined(recognition)]{
		"recognition": recognition[defined(name)]{ name, "organisation": coalesce(body->name, organisation, "") }
	}
`);

export const GET_PROJECT_SLUGS = defineQuery(`
	*[_type == "project" && hasCaseStudy == true && defined(slug.current)].slug.current
`);

export const GET_PROJECT = defineQuery(`
	*[_type == "project" && hasCaseStudy == true && slug.current == $slug][0]{
		"slug": slug.current,
		title,
		"description": coalesce(introduction, ""),
		"hero": { "src": heroImage.asset->url, "alt": coalesce(heroImage.alt, title) },
		"caseBuilder": caseBuilder[]{
			"id": _key,
			_type == "caseSingle" => { "type": "single", "media": media${MEDIA} },
			// NOTE • A two-up side is a media item or the Scatter Drift gallery
			_type == "caseDual" => {
				"type": "dual",
				"media": media[]{
					_type == "caseGalleryScatterDrift" => {
						"type": "gallery",
						"animation": "scatterDrift",
						"images": images[defined(asset)]${GALLERY_IMAGE},
						"background": background.hex
					},
					_type != "caseGalleryScatterDrift" => ${MEDIA}
				}
			},
			_type == "caseModel" => {
				"type": "model",
				"src": model.asset->url,
				"poster": poster.asset->url,
				"alt": coalesce(alt, ""),
				"aspect": poster.asset->metadata.dimensions.aspectRatio,
				"background": background.hex
			},
			_type == "caseParallaxGallery" => {
				"type": "parallax",
				"aspect": coalesce(aspect, "16:10"),
				"images": images[defined(asset)]${GALLERY_IMAGE}
			},
			_type == "caseBeforeAfter" => {
				"type": "beforeAfter",
				"aspect": coalesce(aspect, "16:10"),
				"start": coalesce(start, 50),
				"before": before${GALLERY_IMAGE},
				"after": after${GALLERY_IMAGE}
			},
			// NOTE • Each animated gallery is its own block type, named after its animation.
			// Scatter Drift now lives inside Two up; its mapping stays for any block not yet migrated
			_type match "caseGallery*" => {
				"type": "gallery",
				"animation": select(
					_type == "caseGalleryScatterDrift" => "scatterDrift",
					_type == "caseGalleryPanorama" => "panorama",
					_type == "caseGalleryOrbit" => "orbit"
				),
				"images": images[defined(asset)]${GALLERY_IMAGE},
				"background": background.hex
			}
		},
		"review": reviews[0]->{
			quote,
			author,
			"role": coalesce(role, company, ""),
			"image": avatar.asset->url
		},
		"overview": {
			objectives,
			deliverables,
			// NOTE • Falls back to legacy inline credits until migrations/credits-to-people has run
			"credits": credits[defined(person) || defined(name)]{
				"name": coalesce(person->name, name),
				"role": coalesce(role, ""),
				"image": coalesce(person->image.asset->url, image.asset->url),
				// NOTE • This project's link wins over the person's own
				"url": coalesce(url, person->url)
			},
			// NOTE • organisation is the legacy free-text field, read until migrations/awards-to-organisations has run
			"recognition": recognition[defined(name)]{ name, "organisation": coalesce(body->name, organisation, "") },
			website
		},
		"seo": seo${SEO}
	}
`);
