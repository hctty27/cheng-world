// Managed visits use a separate namespace from the bundled exhibit's title-based saves.
export function managedProjectAchievementKey(url, title)
{
    return `managed-project:${JSON.stringify(title === undefined ? [url] : [url, title])}`
}

export function projectAchievementCatalog(projects, bundledProjects)
{
    const keys = new Set()
    const legacyKeys = new Map()
    const titles = new Map()
    const bundledTitles = new Set(bundledProjects.map(project => project.title))
    for(const project of projects)
    {
        if(!project.url) continue
        const key = project.achievementKey ?? project.title
        keys.add(key)
        if(project.achievementKey)
        {
            const matches = titles.get(project.title) ?? new Set()
            matches.add(key)
            titles.set(project.title, matches)
        }
    }

    // Old saves only contain titles. Never infer a managed visit from a title
    // that also appears in the bundled exhibit or identifies multiple projects.
    for(const [title, matches] of titles)
        if(matches.size === 1 && !bundledTitles.has(title))
            legacyKeys.set(title, matches.values().next().value)

    return { keys, legacyKeys }
}

export function countCatalogVisits(keys, visits)
{
    if(!keys) return visits.size
    let count = 0
    for(const key of keys)
        if(visits.has(key)) count++
    return count
}
