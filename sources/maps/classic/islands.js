// Half the mainland area, rounded to the nearest even side for the terrain grid.
export const side = 2 * Math.round(96 / Math.SQRT2)
export const half = side / 2
export const center = 96 + half
export const limit = 96 + side
export const step = side / 128
