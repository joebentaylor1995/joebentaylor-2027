// Imports
// ------------
import type { RefObject } from 'react';

// Interfaces
// ------------
export interface GpuLayerProps {
	// Whether the panel is open (or closing, or about to open) with its sections in place
	active: boolean;
	panelRef: RefObject<HTMLElement | null>;
	// What the panel is uncovered from under, if it doesn't wipe itself open
	coverRef?: RefObject<HTMLElement | null>;
}
