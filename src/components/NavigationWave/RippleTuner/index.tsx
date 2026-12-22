'use client';

// Imports
// ------------
import { introEasings } from '@parts/Hero/Background/scene-intro';
import { pageWave, prepareNavigationScene } from '@utils/navigationScene';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { type RippleSettings, readRippleSettings, saveRippleSettings, setRippleTest } from '../ripple';
import { type RippleControl, rippleGroups } from './controls';

// Styles
// ------------
import s from './styles.module.scss';

// Constants
// ------------
// Slow-motion choices for playing the ripple, as [playback rate, label]
const RATES = [
	[1, '1×'],
	[0.5, '½×'],
	[0.25, '¼×'],
	[0.1, '⅒×'],
] as const;
// Where the freeze slider starts, as a percentage of the wave's travel
const FREEZE_START = 40;
const SAVED = 'Saved in this browser.';

// Helpers
// ------------
// A saved value as its slider shows it
const shown = (control: RippleControl, settings: RippleSettings) =>
	control.show ? control.show(settings[control.key]) : settings[control.key];

// Component
// ------------
// The page ripple's own tuner (opened with ?ripple): every setting of the wave that plays between
// Home and Projects, grouped by what it changes on screen. It plays the real page change, at full
// speed or in slow motion, and can freeze the ripple at any point over the page being left, where
// every slider redraws it live. Settings are saved in this browser; the test controls never are.
export default function RippleTuner() {
	// State
	const [settings, setSettings] = useState<RippleSettings>(readRippleSettings);
	const [rate, setRate] = useState<number>(1);
	const [isFrozen, setIsFrozen] = useState(false);
	const [point, setPoint] = useState(FREEZE_START);
	const [isCompact, setIsCompact] = useState(false);
	const [status, setStatus] = useState('Changes apply to the next ripple, or straight away while it is frozen.');

	// Derived
	const isOnProjects = /^\/projects\/?$/.test(usePathname());
	const destination = isOnProjects
		? { label: 'Home', path: '/', href: '/?ripple' }
		: { label: 'Projects', path: '/projects', href: '/projects/?ripple' };
	// A frozen ripple needs the page before this one to ripple over
	const lacksOldPage = isFrozen && !pageWave.backdrop;

	// Effects
	// The scenes follow the test controls; closing the tuner lets go of the ripple
	useEffect(() => {
		setRippleTest({ open: true, hold: isFrozen ? point / 100 : null, rate });
	}, [isFrozen, point, rate]);
	useEffect(() => () => setRippleTest({ open: false, hold: null, rate: 1 }), []);

	// Handlers
	// Save the changed settings (null clears them); a frozen ripple redraws with them at once
	const update = (changes: Partial<RippleSettings> | null) => {
		const saved = saveRippleSettings(changes);
		if (!saved) {
			setStatus('Browser storage is unavailable, so settings could not be saved.');
			return;
		}
		setSettings(saved);
		setStatus(changes ? SAVED : 'Reset to the default ripple.');
	};

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(JSON.stringify(settings, null, '\t'));
			setStatus('Copied the settings to the clipboard.');
		} catch {
			setStatus('The clipboard is unavailable.');
		}
	};

	// Render
	return (
		<aside
			className={s.jacket}
			aria-label='Page ripple tuner'
			data-type='bodyS'
			data-state={isCompact ? 'compact' : 'full'}
			data-lenis-prevent
		>
			<header className={s.head}>
				<div className={s.heading}>
					<h2 className={s.title}>Page ripple</h2>
					<button type='button' aria-expanded={!isCompact} onClick={() => setIsCompact(!isCompact)}>
						{isCompact ? 'Show settings' : 'Hide settings'}
					</button>
				</div>

				<div className={s.transport}>
					<Link
						className={s.play}
						href={destination.href}
						onNavigate={() => prepareNavigationScene(destination.path)}
					>
						Play ripple to {destination.label}
					</Link>
					<fieldset className={s.rates}>
						<legend>Speed</legend>
						{RATES.map(([value, label]) => (
							<button
								key={value}
								type='button'
								aria-pressed={rate === value}
								onClick={() => setRate(value)}
							>
								{label}
							</button>
						))}
					</fieldset>
				</div>

				<div className={s.freeze}>
					<label className={s.toggle}>
						<input
							type='checkbox'
							checked={isFrozen}
							onChange={event => setIsFrozen(event.target.checked)}
						/>
						Freeze the ripple
						<output>{isFrozen ? `${point}%` : 'off'}</output>
					</label>
					<input
						type='range'
						aria-label='Freeze at'
						min={0}
						max={100}
						step={1}
						value={point}
						disabled={!isFrozen}
						onChange={event => setPoint(Number(event.target.value))}
					/>
					<p className={s.hint}>
						{lacksOldPage
							? 'Play the ripple once first, so there is an old page to freeze it over.'
							: 'Drag to scrub through the wave. Every setting below redraws it live.'}
					</p>
				</div>
			</header>

			<div className={s.groups}>
				{rippleGroups.map(group => (
					<details key={group.title} className={s.group} open={group.isOpen}>
						<summary>{group.title}</summary>
						<p className={s.note}>{group.note}</p>
						{group.hasEase && (
							<label className={s.control}>
								<span className={s.row}>Motion</span>
								<select
									value={settings.ease}
									onChange={event => update({ ease: event.target.value as RippleSettings['ease'] })}
								>
									{Object.entries(introEasings).map(([value, label]) => (
										<option key={value} value={value}>
											{label}
										</option>
									))}
								</select>
								<span className={s.hint}>How the wave speeds up and slows down as it travels.</span>
							</label>
						)}
						{group.controls.map(control => (
							<label key={control.key} className={s.control}>
								<span className={s.row}>
									{control.label}
									<output>
										{shown(control, settings)}
										{control.unit}
									</output>
								</span>
								<input
									type='range'
									min={control.min}
									max={control.max}
									step={control.step}
									value={shown(control, settings)}
									onChange={event => {
										const value = Number(event.target.value);
										update({ [control.key]: control.store ? control.store(value) : value });
									}}
								/>
								<span className={s.hint}>{control.hint}</span>
							</label>
						))}
					</details>
				))}
			</div>

			<footer className={s.foot}>
				<p role='status'>{status}</p>
				<div className={s.actions}>
					<button type='button' onClick={() => update(null)}>
						Reset all
					</button>
					<button type='button' onClick={copy}>
						Copy settings
					</button>
				</div>
			</footer>
		</aside>
	);
}
