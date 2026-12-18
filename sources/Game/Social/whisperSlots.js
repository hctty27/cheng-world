// Diff approved snapshots against the fixed scene buffer. Recycle first so
// replacing the 30th row cannot evict an unrelated item or lose the new row.
export function reconcileWhisperSlots(items, rows, release, assign)
{
    const next = new Map(rows.slice(0, items.length).map(row => [row.id, row]))
    const retained = new Map()
    const free = []
    for(const item of items)
    {
        if(!item.available && next.has(item.id)) retained.set(item.id, item)
        else
        {
            if(!item.available) release(item)
            free.push(item)
        }
    }
    for(const row of next.values())
    {
        const existing = retained.get(row.id)
        const item = existing ?? free.shift()
        if(existing && item.message === row.message && item.countryCode === row.countryCode &&
            item.position.x === row.position[0] && item.position.y === row.position[1] && item.position.z === row.position[2])
            continue
        assign(item, row, !existing)
    }
}
