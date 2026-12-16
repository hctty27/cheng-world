import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, PerspectiveCamera, Vector3 } from 'three/webgpu'
import { Mirrors } from '../sources/Game/Vehicles/Mirrors.js'

function fixture()
{
    const mirrors = new Mirrors(new Group())
    const chassis = { visible: false }
    const cockpit = { root: { visible: true } }
    const driving = {
        cockpit, forward: new Vector3(0, 0, -1), right: new Vector3(1, 0, 0), yaw: 0, reversing: false
    }
    const calls = []
    const renderer = {
        target: 'main',
        getRenderTarget() { return this.target },
        setRenderTarget(target) { this.target = target },
        render(scene, camera)
        {
            assert.equal(cockpit.root.visible, false)
            calls.push({ camera, exterior: chassis.visible, target: this.target })
        }
    }
    const game = {
        scene: {}, ticker: { elapsed: 0 }, quality: { level: 0 }, rendering: { renderer },
        physicalVehicle: { renderPose: { position: new Vector3(4, 1, 8) } },
        world: { visualVehicle: { parts: { chassis } } }
    }
    function render()
    {
        mirrors.render(game, driving)
        assert.equal(renderer.target, 'main')
        assert.equal(cockpit.root.visible, true)
        assert.equal(chassis.visible, false)
    }
    return { game, driving, mirrors, render, calls, renderer }
}

test('Each mirror has an independent, horizontally flipped view and a staggered refresh', () =>
{
    const { render, calls, game, mirrors } = fixture()
    render()
    render()
    assert.equal(calls.length, 1)
    for(let i = 1; i < 3; i++)
    {
        game.ticker.elapsed += 0.1
        render()
    }
    assert.equal(new Set(calls.map(call => call.target)).size, 3)
    assert.deepEqual(calls.map(call => call.exterior), [false, true, true])
    for(const [i, { side, group }] of mirrors.items.entries())
    {
        const { camera } = calls[i]
        const direction = camera.getWorldDirection(new Vector3())
        assert.ok(direction.z > 0.8)
        assert.ok(Math.abs(direction.x - 0.38 * side) < 0.02)
        assert.ok(Math.abs(camera.position.x - 4 - 0.73 * side) < 0.001)
        const { position, uv } = group.children.find(m => m.material.map).geometry.attributes
        for(let j = 0; j < position.count; j++)
            assert.ok(Math.abs(uv.getX(j) + position.getX(j) - 0.5) < 0.0001 &&
                Math.abs(uv.getY(j) + position.getY(j) - 0.5) < 0.0001)
    }
})

test('Side mirrors dip in reverse, follow heading and reduce resolution on low quality', () =>
{
    const { render, calls, game, driving } = fixture()
    game.quality.level = 1
    driving.reversing = true
    driving.yaw = Math.PI / 2
    driving.forward.set(-1, 0, 0)
    driving.right.set(0, 0, -1)
    for(let i = 0; i < 3; i++)
    {
        game.ticker.elapsed += 0.1
        render()
    }
    for(const [i, { camera, target }] of calls.entries())
    {
        const direction = camera.getWorldDirection(new Vector3())
        assert.ok(direction.x > 0.8)
        assert.equal(target.width, i ? 128 : 224)
        assert.ok(i ? direction.y < -0.3 : direction.y > -0.1)
    }
})

test('A failed mirror render restores the cockpit, exterior and active framebuffer', () =>
{
    const { renderer, render, driving, game } = fixture()
    renderer.render = () => { throw Error('render failed') }
    assert.throws(render, /render failed/)
    assert.equal(renderer.target, 'main')
    assert.equal(driving.cockpit.root.visible, true)
    assert.equal(game.world.visualVehicle.parts.chassis.visible, false)
})

test('All three mirrors stay in frame on portrait and landscape screens', () =>
{
    const { mirrors } = fixture()
    for(const aspect of [390 / 780, 1, 16 / 9, 21 / 9])
    {
        const camera = new PerspectiveCamera(aspect < 1 ? 81 : 64, aspect, 0.035, 100)
        camera.rotation.x = -0.09
        camera.updateMatrixWorld()
        mirrors.layout(camera, 0)
        mirrors.root.updateMatrixWorld()
        for(const { group, glass } of mirrors.items)
        {
            const { position } = glass.geometry.attributes
            for(let i = 0; i < position.count; i++)
            {
                const point = new Vector3().fromBufferAttribute(position, i)
                    .applyMatrix4(group.matrixWorld).project(camera)
                assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1)
            }
        }
    }
})
