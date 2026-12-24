'use client';

// Imports
// ------------
import { createContext, useEffect, useMemo, useRef, useState } from 'react';

// Context
// ------------
export const PerformanceContext = createContext({
	isReducedMotion: false,
	devicePixelRatio: 1,
});

// Helpers
// ------------
const readPerformanceState = () =>
	typeof window === 'undefined'
		? { isReducedMotion: false, devicePixelRatio: 1 }
		: {
				isReducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
				devicePixelRatio: window.devicePixelRatio || 1,
			};

// Component
// ------------
export const PerformanceProvider = ({ children }: { children: React.ReactNode }) => {
	// State
	// NOTE • Read on the browser's first render rather than in an effect: SmoothScroll leaves Lenis out for
	// reduced motion, and learning of it later made React throw the whole page away and build it again.
	// The server can't know it, so nothing that reads this may render different HTML from it.
	const [performanceState, setPerformanceState] = useState(readPerformanceState);

	// Refs
	// Track if component is mounted to prevent state updates after unmount
	const isMountedRef = useRef(true);
	const mediaQueryRef = useRef<MediaQueryList | null>(null);

	// Effects
	useEffect(() => {
		// Safety check for SSR
		if (typeof window === 'undefined') {
			return;
		}

		isMountedRef.current = true;

		// Initialize state
		const updatePerformanceState = () => {
			if (!isMountedRef.current) return;

			setPerformanceState(readPerformanceState());
		};

		// Initial state update
		updatePerformanceState();

		// Listen for changes to reduced motion preference
		const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
		mediaQueryRef.current = mediaQuery;

		// Modern browsers support addEventListener on MediaQueryList
		const handleChange = () => {
			if (isMountedRef.current) {
				updatePerformanceState();
			}
		};

		if (mediaQuery.addEventListener) {
			mediaQuery.addEventListener('change', handleChange);
		} else {
			// Fallback for older browsers
			mediaQuery.addListener(handleChange);
		}

		// Cleanup function to prevent memory leaks
		return () => {
			isMountedRef.current = false;

			if (mediaQueryRef.current) {
				if (mediaQueryRef.current.removeEventListener) {
					mediaQueryRef.current.removeEventListener('change', handleChange);
				} else {
					// Fallback for older browsers
					mediaQueryRef.current.removeListener(handleChange);
				}
				mediaQueryRef.current = null;
			}
		};
	}, []);

	// Derived
	const value = useMemo(() => performanceState, [performanceState]);

	// Render
	return <PerformanceContext.Provider value={value}>{children}</PerformanceContext.Provider>;
};

// Exports
// ------------
// For documentation, see `docs/Tackl/PerformanceContext.md`
