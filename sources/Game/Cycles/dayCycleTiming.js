import { lerp } from '../utilities/maths.js'

export const dayCycleDuration = 4 * 60

const brightEnd = .225
const deepNightStart = .35
const deepNightEnd = .60
const brightStart = .725
const dusk = lerp(brightEnd, deepNightStart, .5)
const dawn = lerp(deepNightEnd, brightStart, .5)

export const dayCycleStops = [
    [ 'day', 0 ],
    [ 'day', brightEnd ],
    [ 'dusk', dusk ],
    [ 'night', deepNightStart ],
    [ 'night', deepNightEnd ],
    [ 'dawn', dawn ],
    [ 'day', brightStart ],
]

export const dayCycleIntervals = [
    // Night effects used to start at dusk and end between full night and
    // dawn. Keep those same lighting levels as the transitions get shorter.
    { name: 'night', start: dusk, end: lerp(deepNightEnd, dawn, .5) },
    { name: 'deepNight', start: deepNightStart, end: deepNightEnd },
]

// Preserve event looks using a fraction of the dawn-to-day blend, rather
// than anchoring them to a specific real-time point in the loop.
export const daybreakProgress = fraction => lerp(dawn, brightStart, fraction)
