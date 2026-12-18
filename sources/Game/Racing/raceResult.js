export function raceTimingIssue(timings)
{
    if(!Array.isArray(timings) || timings.length !== 9) return 'checkpoint-count'
    if(!timings.every((value, i) => Number.isSafeInteger(value) && value >= 0 && (!i || value > timings[i - 1])))
        return 'checkpoint-order'
    if(timings.at(-1) < 3500 || timings.at(-1) > 600000) return 'duration-range'
    return null
}

export function validRaceTimings(timings)
{
    return raceTimingIssue(timings) === null
}

// A local finish is always viewable. Only the separate submit control depends
// on validation, the live run proof and the current ranking cut-off.
export function raceResultPresentation(result, { connected, verified, scores, maxTime })
{
    if(!result) return { form: false, status: null }
    if(result.submission === 'saved') return { form: false, status: 'circuit.saved' }
    const problem = raceTimingIssue(result.timings)
    if(problem) return { form: false, status: 'circuit.finishTiming', reason: problem }
    if(!connected || !verified)
    {
        const reason = !connected ? 'offline' : result.run?.nonce ? 'proof-lost' :
            result.run?.sent ? 'proof-not-received' : 'proof-not-requested'
        const status = result.submission === 'unknown' ? 'circuit.finishUnconfirmed' :
            reason === 'offline' ? 'circuit.finishOffline' :
            reason === 'proof-lost' ? 'circuit.finishProofLost' : 'circuit.finishUnverified'
        return { form: false, status, reason }
    }

    if(result.submission === 'saving') return { form: true, status: 'circuit.saving' }
    if(result.submission === 'unknown') return { form: true, status: 'circuit.saveUnknown' }
    if(scores?.length >= 10 && result.timings.at(-1) >= maxTime)
        return { form: false, status: 'circuit.missed' }
    return { form: true, status: result.submission === 'rejected' ? 'circuit.saveRejected' : null }
}
