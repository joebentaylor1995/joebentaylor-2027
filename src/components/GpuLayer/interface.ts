// Imports
// ------------
import type { RefObject } from 'react';

// Interfaces
// ------------
export interface GpuLayerProps {
	// Whether the panel is open (or closing) with its sections in place
	active: boolean;
	panelRef: RefObject<HTMLElement | null>;
}
