import { dayCycleIntervals, dayCycleStops } from '../Cycles/dayCycleTiming.js'

const nightInterval = dayCycleIntervals.find(interval => interval.name === 'night')
const daylightStart = dayCycleStops.at(-1)[1]
export const isHeadlightNight = progress => progress >= nightInterval.start && progress < daylightStart
export const nextHeadlightMode = mode => (mode + 1) % 3

// A manual choice persists within a day/night period. Only crossing the
// actual day-cycle boundary reapplies the automatic lighting default.
export class HeadlightMode
{
    constructor(progress)
    {
        this.night = isHeadlightNight(progress)
        this.mode = this.night ? 1 : 0
    }
    update(progress)
    {
        const night = isHeadlightNight(progress)
        if(night !== this.night)
        {
            this.night = night
            this.mode = night ? 1 : 0
        }
        return this.mode
    }
    cycle()
    {
        this.mode = nextHeadlightMode(this.mode)
        return this.mode
    }
}
