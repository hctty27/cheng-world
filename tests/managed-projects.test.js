import test from 'node:test'
import assert from 'node:assert/strict'
import { projectAPI, managedProjects } from '../sources/data/managedProjects.js'

test('projects endpoint uses existing HTTPS race origin or explicit local test URL', () => {
    assert.equal(projectAPI('', 'wss://api.example.com/race'), 'https://api.example.com/api/projects')
    assert.equal(projectAPI('http://127.0.0.1:8080/api/projects'), 'http://127.0.0.1:8080/api/projects')
    assert.equal(projectAPI('http://example.com/api/projects'), null)
    assert.equal(projectAPI('', 'wss://user:password@api.example.com/race'), null)
    assert.equal(projectAPI('', undefined), null)
})

test('unconfigured feed preserves bundled projects; empty published feed never restores them', () => {
    assert.equal(managedProjects({ configured: false, projects: [] }), null)
    const empty = managedProjects({ configured: true, projects: [] })
    assert.equal(empty.length, 1)
    assert.equal(empty[0].url, '')
    assert.deepEqual(empty[0].images, [''])
})

test('managed cards keep order and discard unsafe URLs', () => {
    const projects = managedProjects({ configured: true, projects: [
        { title: 'Never', url: 'javascript:alert(1)' },
        { title: 'OpenShell', url: 'https://example.com/openshell', cover: 'data:text/html,broken' },
        { title: 'CloudCut', url: 'https://example.com/cloudcut', cover: 'https://example.com/cloudcut.webp', description: '本地与云盘视频剪辑' },
    ] })
    assert.deepEqual(projects.map(p => p.title), ['OpenShell','CloudCut'])
    assert.deepEqual(projects[0].images, [''])
    assert.deepEqual(projects[1].attributes.at, ['本地与云盘视频剪辑'])
})
