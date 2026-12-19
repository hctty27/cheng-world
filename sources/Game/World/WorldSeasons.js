// World decorations follow the real calendar in Beijing, not the in-game day cycle.
const calendar = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    calendar: 'gregory',
    numberingSystem: 'latn',
    month: '2-digit',
    day: '2-digit'
})

// Inclusive recurring MM-DD windows. A window can wrap across January 1.
const worldSeasons = [
    { id: 'riversideChristmas', from: '12-01', through: '12-31' }
]

export function activeWorldSeasons(now = new Date(), schedule = worldSeasons)
{
    const parts = calendar.formatToParts(now)
    const today = parts.find(part => part.type === 'month').value + '-' + parts.find(part => part.type === 'day').value
    return schedule.filter(({ from, through }) => from <= through
        ? today >= from && today <= through
        : today >= from || today <= through
    ).map(({ id }) => id)
}
