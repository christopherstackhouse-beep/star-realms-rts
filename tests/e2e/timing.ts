// Software WebGL can take seconds per frame. Keep gameplay clocks and assertions intact.
export const wallTime = (ms: number) => process.env.PLAYWRIGHT_SOFTWARE_GL === '1' ? ms * 6 : ms;
