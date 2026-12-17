/** A duration in seconds as `m:ss`, for timers and players (for example `3:05`). */
export function formatMinutesSeconds(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
