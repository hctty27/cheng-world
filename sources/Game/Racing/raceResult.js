export function validRaceTimings(timings)
{
    return Array.isArray(timings) && timings.length === 9 &&
        timings.every((value, i) => Number.isSafeInteger(value) && value >= 0 && (!i || value > timings[i - 1])) &&
        timings.at(-1) >= 3500 && timings.at(-1) <= 600000
}

// A local finish is always viewable. Only the separate submit control depends
// on validation, the live run proof and the current ranking cut-off.
export function raceResultPresentation(result, { connected, verified, scores, maxTime })
{
    if(!result) return { form: false, status: null }
    if(result.submission === 'saved') return { form: false, status: 'circuit.saved' }
    if(!connected || !verified || !validRaceTimings(result.timings))
    {
        if(result.submission === 'unknown') return { form: false, status: 'circuit.finishUnconfirmed' }
        return { form: false, status: connected ? 'circuit.finishUnverified' : 'circuit.finishOffline' }
    }

    if(result.submission === 'saving') return { form: true, status: 'circuit.saving' }
    if(result.submission === 'unknown') return { form: true, status: 'circuit.saveUnknown' }
    if(scores?.length >= 10 && result.timings.at(-1) >= maxTime)
        return { form: false, status: 'circuit.missed' }
    return { form: true, status: result.submission === 'rejected' ? 'circuit.saveRejected' : null }
}
