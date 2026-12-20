import assert from 'node:assert/strict'
import test from 'node:test'
import bundled from '../sources/data/projects.js'
import { managedProjects } from '../sources/data/managedProjects.js'
import { countCatalogVisits, projectAchievementCatalog } from '../sources/data/projectAchievement.js'

const row = (title, name, visible = true) => ({ title, url: `https://github.com/example/${name}`, visible })
const published = (...projects) => managedProjects({ configured: true, projects })

test('only the currently displayed published projects contribute to achievement progress', () => {
    const projects = published(row('OpenShell', 'openshell'), row('CloudCut', 'cloudcut'), row('Hidden', 'hidden', false), { title: 'Bad', url: 'http://example.com' })
    const catalog = projectAchievementCatalog(projects, bundled)
    assert.equal(catalog.keys.size, 2)
    const visits = new Set([bundled[0].title, projects[0].achievementKey, 'removed-project'])
    assert.equal(countCatalogVisits(catalog.keys, visits), 1)
    const updated = published(row('CloudCut new title', 'cloudcut'), row('OpenShell new title', 'openshell'))
    assert.equal(updated[1].achievementKey, projects[0].achievementKey)
    assert.equal(countCatalogVisits(projectAchievementCatalog(updated, bundled).keys, visits), 1)
    assert.equal(countCatalogVisits(projectAchievementCatalog(updated.slice(0, 1), bundled).keys, visits), 0)
})

test('bundled fallback retains old title visits; an empty publish has no placeholder goal', () => {
    assert.equal(managedProjects({ configured: false, projects: [] }), null)
    const fallback = projectAchievementCatalog(bundled, bundled)
    assert.equal(fallback.keys.size, bundled.length)
    assert.equal(countCatalogVisits(fallback.keys, new Set([bundled[0].title, 'unused'])), 1)
    assert.equal(projectAchievementCatalog(published(), bundled).keys.size, 0)
})

test('legacy title visits are migrated only when unambiguous', () => {
    const projects = published(row('Unique', 'one'), row('Duplicate', 'two'), row('Duplicate', 'three'), row(bundled[0].title, 'four'))
    const catalog = projectAchievementCatalog(projects, bundled)
    assert.equal(catalog.legacyKeys.get('Unique'), projects[0].achievementKey)
    assert.equal(catalog.legacyKeys.has('Duplicate'), false)
    assert.equal(catalog.legacyKeys.has(bundled[0].title), false)
})

test('different published entries sharing a link can both count', () => {
    const projects = published(row('First', 'shared'), row('Second', 'shared'))
    const catalog = projectAchievementCatalog(projects, bundled)
    assert.equal(catalog.keys.size, 2)
    assert.notEqual(projects[0].achievementKey, projects[1].achievementKey)
})
