const modes = Object.freeze([ 'overhead', 'driver', 'chase', 'chaseFar' ])
const exteriorModes = Object.freeze(modes.filter(mode => mode !== 'driver'))

export function drivingViewModes(hasCabin)
{
    return hasCabin ? modes : exteriorModes
}

export function isChaseView(mode)
{
    return mode === 'chase' || mode === 'chaseFar'
}
