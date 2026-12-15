import { profile, profileMessages } from '../sources/data/profile.js'

const messages = profileMessages('zh-CN')
const values = {
    name: profile.name,
    site: profile.site,
    github: profile.github,
    repository: profile.repository,
    title: messages['site.title'],
    description: messages['site.description']
}

export function renderProfile(html)
{
    return html.replace(/\{\{(\w+)\}\}/g, (_, key) =>
    {
        if(!Object.hasOwn(values, key))
            throw new Error('Unknown profile field ' + key)
        return values[key].replaceAll('&', '&amp;').replaceAll('"', '&quot;')
            .replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    })
}
