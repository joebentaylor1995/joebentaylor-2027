// Imports
// ------------
import PageTitleReveal from '@parts/PageTitleReveal';
import SpecialHeading from '@parts/SpecialHeading';
import Image from 'next/image';

// Styles + Interfaces
// ------------
import type { ProjectOverviewProps } from './interface';
import s from './styles.module.scss';

// Component
// ------------
// NOTE • The "Project Overview" block of a case study: heading, then the objectives
// beside their label, with deliverables, credits, recognition and the website link below.
// data-objectives-* are read by ProjectExperience to pin the label while the panel scrolls.
const ProjectOverview = ({ overview, eyebrow }: ProjectOverviewProps) => (
	<section className={s.jacket} aria-labelledby='project-overview-title' data-project-overview>
		<div className={s.heading}>
			{eyebrow && <SpecialHeading text={eyebrow} tag='h1' />}
			<h2 id='project-overview-title' data-type='displayL'>
				<span>Project</span>
				<br />
				Overview
			</h2>
		</div>
		<div className={s.content} data-objectives-layout>
			<div className={s.label} data-objectives-label>
				<SpecialHeading text='Objectives' tag='h3' />
			</div>
			<div className={s.details}>
				<div className={s.objectives} data-type='bodyL'>
					{overview.objectives.map(paragraph => (
						<p key={paragraph}>
							<PageTitleReveal variant='words' trigger='view' replay>
								{paragraph}
							</PageTitleReveal>
						</p>
					))}
				</div>
				<div className={s.group} data-kind='deliverables'>
					<h3 data-type='bodyM'>Deliverables</h3>
					<ul className={s.deliverables} data-type='bodyM'>
						{overview.deliverables.map(item => (
							<li key={item}>{item}</li>
						))}
					</ul>
				</div>
				{/* NOTE • Credits and Recognition are optional — hidden when empty */}
				{overview.credits.length > 0 && (
					<div className={s.group}>
						<h3 data-type='bodyM'>Credits</h3>
						<ul className={s.credits}>
							{overview.credits.map(credit => {
								const body = (
									<>
										{credit.image && (
											<Image
												src={credit.image}
												alt=''
												// NOTE • Drawn at 48px: twice that so a face holds its detail on any screen
												width={96}
												height={96}
												quality={90}
												crossOrigin='anonymous'
												data-cursor-sticky
												data-cursor-fit
											/>
										)}
										<p data-type='bodyM'>
											<span className={s.creditName}>{credit.name}</span>{' '}
											<span data-type='bodyS'>{credit.role}</span>
										</p>
									</>
								);

								return (
									<li className={s.credit} key={credit.name}>
										{/* NOTE • Linked when the person (or this credit) has a URL */}
										{credit.url ? (
											<a
												className={s.creditLink}
												href={credit.url}
												target='_blank'
												rel='noopener noreferrer'
											>
												{body}
												<span className={s.srOnly}> (opens in a new tab)</span>
											</a>
										) : (
											body
										)}
									</li>
								);
							})}
						</ul>
					</div>
				)}
				{overview.recognition.length > 0 && (
					<div className={s.group}>
						<h3 data-type='bodyM'>Recognition</h3>
						<ul className={s.awards}>
							{overview.recognition.map(award => (
								<li key={`${award.name}-${award.organisation}`} data-type='bodyM'>
									{award.name}
									<span data-type='bodyS'>{award.organisation}</span>
								</li>
							))}
						</ul>
					</div>
				)}
				{overview.website ? (
					<a
						className={s.website}
						data-button-050=''
						data-cursor-sticky
						data-cursor-fit
						data-type='bodyS'
						href={overview.website}
						target='_blank'
						rel='noopener noreferrer'
					>
						<span className={s.websiteFill} aria-hidden='true' />
						<span className={s.websiteInner}>
							<span className={s.websiteText}>View Website</span>
						</span>
						<span className={s.srOnly}> (opens in a new tab)</span>
					</a>
				) : (
					<button className={s.website} data-type='bodyS' type='button' disabled>
						View Website
					</button>
				)}
			</div>
		</div>
	</section>
);

// Exports
// ------------
export default ProjectOverview;
