import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BoxGeometry, Group, Mesh, Object3D } from 'three/webgpu'
import { renderProfile } from '../scripts/profile.js'
import { profile, profileMessages } from '../sources/data/profile.js'
import social from '../sources/data/social.js'
import { buildLandingSign } from '../sources/Game/World/Areas/LandingSign.js'

test('The HTML uses public profile data even before the game starts', () =>
{
    const html = renderProfile(readFileSync(new URL('../sources/index.html', import.meta.url), 'utf8'))
    assert.ok(html.includes(`<link rel="canonical" href="${profile.site}">`))
    assert.ok(html.includes(`content="${profileMessages('zh-CN')['site.description']}"`))
    assert.ok(html.includes(`href="${profile.github}"`))
    assert.ok(html.includes(`href="${profile.repository}"`))
    assert.doesNotMatch(html, /{{|googletagmanager|mailto:|discord.com|bruno-simon.com/i)
    assert.throws(() => renderProfile('{{unknown}}'))
})

test('Each language covers six exhibits, and social links have fixed slots', () =>
{
    for(const language of [ 'zh-CN', 'zh-TW', 'en' ])
    {
        assert.equal(profile.topics[language].length, 6)
        assert.ok(profile.topics[language].every(row => row.trim()))
    }
    assert.equal(new Set(social.map(link => link.slot)).size, social.length)
    assert.ok(social.every(link => Number.isInteger(link.slot) && link.slot >= 0 && link.slot < 8))
})

test('The ten landing letters have separate geometry and non-overlapping colliders', () =>
{
    const model = new Group()
    for(let i = 0; i < 10; i++)
    {
        const mesh = new Mesh(new BoxGeometry())
        mesh.name = 'refLettersPhysicalDynamic' + i
        mesh.position.set(i, 1, 0)
        const collider = new Object3D()
        collider.name = 'cuboid'
        mesh.add(collider)
        model.add(mesh)
    }
    buildLandingSign(model)
    assert.equal(new Set(model.children.map(child => child.geometry)).size, 10)
    for(const [ i, mesh ] of model.children.entries())
    {
        mesh.geometry.computeBoundingBox()
        const bounds = mesh.geometry.boundingBox
        assert.ok(bounds.max.x > 0.5 && bounds.max.y > 0.6)
        if(i > 0)
            assert.ok(mesh.position.x - model.children[i - 1].position.x > mesh.children[0].scale.x)
    }
})
