import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'
import { Yu7Mirrors } from '../sources/Game/Vehicles/Yu7Mirrors.js'

function fixture()
{
    const chassis = new THREE.Group()
    for(const [name, x, y, z] of [
        ['Yu7carInternal_Frame_Bottom_pasted__blinn6_Mirrors_0', .161, -.092, 0],
        ['Yu7carRearviewMirror_2_pasted__blinn25_Mirrors_0', .24, -.216, -.64],
        ['Yu7carRearviewMirror_3_pasted__blinn25_Mirrors_0', .24, -.216, .64],
        ['Yu7carMirror_top_2_Blaack_Paint_0', .24, -.216, -.64]
    ])
    {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(.15, .04), new THREE.MeshBasicMaterial())
        mesh.name = name
        mesh.rotation.y = -Math.PI / 2
        mesh.position.set(x, y, z)
        chassis.add(mesh)
    }
    const camera = new THREE.PerspectiveCamera(66, 1.9, .04, 120)
    camera.position.set(-.10, -.16, -.26)
    camera.lookAt(1, -.26, -.26)
    let target = { main: true }
    const renders = []
    const game = {
        view: { camera }, scene: chassis, quality: { level: 2 }, ticker: { elapsed: 0 },
        physicalVehicle: { renderPose: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() } },
        rendering: { renderer: {
            getRenderTarget: () => target,
            setRenderTarget: value => { target = value },
            render: (_, feedCamera) =>
            {
                assert.equal(chassis.visible, false)
                assert.ok(target?.isRenderTarget)
                renders.push({ time: game.ticker.elapsed, direction: feedCamera.getWorldDirection(new THREE.Vector3()) })
            }
        } }
    }
    return { chassis, game, renders }
}

test('native lens UVs preserve the entire original surface and do not modify the housing', () =>
{
    const { chassis, game } = fixture()
    const housing = chassis.children.at(-1)
    const housingMaterial = housing.material
    const mirrors = new Yu7Mirrors(chassis)
    assert.deepEqual(mirrors.feeds.map(feed => feed.kind), ['cabin', 'left', 'right'])
    for(const feed of mirrors.feeds)
    {
        assert.deepEqual(feed.geometry.getAttribute('position').array, feed.baseGeometry.getAttribute('position').array)
        const uv = feed.geometry.getAttribute('uv')
        for(const channel of ['getX', 'getY'])
            assert.deepEqual(Array.from({ length: uv.count }, (_, i) => uv[channel](i)).sort(), [0, 0, 1, 1])
    }
    mirrors.active = true
    mirrors.render(game)
    const cabin = mirrors.feeds[0]
    assert.equal(cabin.glass.material, cabin.material)
    assert.equal(chassis.visible, true)
    assert.deepEqual(game.rendering.renderer.getRenderTarget(), { main: true })
    assert.equal(housing.material, housingMaterial)
    mirrors.dispose()
    assert.equal(cabin.glass.geometry, cabin.baseGeometry)
    assert.equal(cabin.glass.material, cabin.baseMaterial)
})

test('mirror passes share a 20/10 Hz budget, skip an off-screen lens, and point rearward', () =>
{
    for(const level of [1, 3])
    {
        const { chassis, game, renders } = fixture()
        game.quality.level = level
        const mirrors = new Yu7Mirrors(chassis)
        mirrors.active = true
        for(let i = 0; i < 60; i++)
        {
            game.ticker.elapsed = i / 60
            mirrors.render(game)
            mirrors.render(game)
        }
        assert.equal(renders.length, level === 1 ? 10 : 20)
        assert.ok(renders.every(({ direction }) => direction.x < -.9 && direction.z < .001))
        assert.ok(renders.some(({ direction }) => direction.z < -.2))
        assert.equal(mirrors.feeds.find(feed => feed.kind === 'right').ready, false)

        game.ticker.elapsed = 1
        game.view.camera.lookAt(.7, -.2, .65)
        mirrors.render(game)
        assert.equal(mirrors.feeds.find(feed => feed.kind === 'right').ready, true)
        assert.ok(renders.at(-1).direction.z > .2)
        mirrors.dispose()
    }
})
