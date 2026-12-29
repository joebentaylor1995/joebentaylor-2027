// Types
// ------------
export interface FetchGameProps {
	onPlayingChange?: (isPlaying: boolean) => void;
}

// What the page lends the game inside its frame (read by games/fetch/src/boot.js)
export interface FetchHost {
	audio: AudioContext;
	song: HTMLAudioElement;
	// Set by the game: a song can only be wired into the sound once, so a restart picks this up again
	source?: MediaElementAudioSourceNode;
	close: () => void;
	restart: () => void;
}

declare global {
	interface Window {
		fetchHost?: FetchHost;
	}
}
