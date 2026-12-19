import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MapArtwork, mapDay, mapNight } from '../sources/Game/MapArtwork.js'
import { CockpitMap } from '../sources/Game/Vehicles/CockpitMap.js'

function fixture()
{
    let ms = 1
    const images = []
    const art = new MapArtwork(() =>
    {
        const image = { naturalWidth: 0 }
        images.push(image)
        return image
    }, () => ms)
    const load = i => { images[i].naturalWidth = 512; images[i].onload() }
    const advance = d => { ms += d }
    return { art, images, load, advance }
}

test('a slow or failed night map preserves the day map and recovers without reloading the page', () =>
{
    const { art, images, load, advance } = fixture()
    assert.deepEqual(images.map(img => img.src), [mapDay, mapNight])
    assert.equal(art.get(mapNight), null)
    load(0)
    assert.equal(art.get(mapNight), images[0])
    images[1].onerror()
    for(let i = 0; i < 30; i++) assert.equal(art.get(mapNight), images[0])
    assert.equal(images.length, 2)
    advance(1000)
    assert.equal(art.get(mapNight), images[0])
    assert.equal(images[2].src, mapNight)
    load(2)
    assert.equal(art.get(mapNight), images[2])
    assert.equal(art.get(mapDay), images[0])
    assert.equal(images.length, 3)
})

test('a stationary cockpit redraws when the preferred artwork becomes ready', () =>
{
    const { art, images, load } = fixture()
    const draws = []
    const ctx = new Proxy({ drawImage: (image, ..._args) => draws.push(image) }, {
        get: (target, key) => target[key] ?? (() => {})
    })
    const cockpit = new CockpitMap({ ctx, texture: {} })
    const map = { artwork: art, textureUrl: mapNight, worldToMap: () => ({ x: .5, y: .5 }) }
    const game = { map, physicalVehicle: { position: { x: 0, z: 0 } }, ticker: { elapsed: 0 },
        terrain: { size: 100 }, i18n: { language: 'zh-CN' }, respawns: { items: new Map() } }
    load(0)
    cockpit.update(game, 0)
    assert.deepEqual(draws, [images[0]])
    load(1)
    game.ticker.elapsed = 1
    cockpit.update(game, 0)
    assert.deepEqual(draws, images)
    game.ticker.elapsed = 2
    cockpit.update(game, 0)
    assert.deepEqual(draws, images)
})

test('disposing map artwork drops pending listeners and prevents new requests', () =>
{
    const { art, images } = fixture()
    art.dispose()
    assert.equal(images[0].onload, null)
    assert.equal(images[1].onerror, null)
    assert.equal(art.get(mapDay), null)
    assert.equal(images.length, 2)
})
