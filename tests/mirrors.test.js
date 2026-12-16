import test from 'node:test'
import assert from 'node:assert/strict'
import { Euler, Group, PerspectiveCamera, Quaternion, Vector3 } from 'three/webgpu'
import { RearViewMirror } from '../sources/Game/Vehicles/RearViewMirror.js'

function fixture()
{
    const mirror = new RearViewMirror(new Group())
    const chassis = { visible: false }
    const cockpit = { root: { visible: true } }
    const driving = {
        cockpit, forward: new Vector3(0, 0, -1), yaw: 0, reversing: false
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
        visualVehicle: { parts: { chassis } }
    }
    function render()
    {
        mirror.render(game, driving)
        assert.equal(renderer.target, 'main')
        assert.equal(cockpit.root.visible, true)
        assert.equal(chassis.visible, false)
    }
    return { game, driving, mirror, render, calls, renderer }
}

test('Only one rear-facing mirror is rendered and its image is mirrored horizontally', () =>
{
    const { render, calls, game, mirror } = fixture()
    assert.equal(mirror.root.children.length, 1)
    render()
    render()
    assert.equal(calls.length, 1)
    for(let i = 0; i < 3; i++)
    {
        game.ticker.elapsed += 0.1
        render()
    }
    assert.equal(calls.length, 4)
    assert.equal(new Set(calls.map(call => call.target)).size, 1)
    assert.ok(calls.every(call => !call.exterior))
    const { camera, glass } = mirror.display
    assert.ok(camera.getWorldDirection(new Vector3()).z > 0.99)
    assert.equal(camera.position.x, 4)
    const { position, uv } = glass.geometry.attributes
    for(let j = 0; j < position.count; j++)
        assert.ok(Math.abs(uv.getX(j) + position.getX(j) - 0.5) < 0.0001 &&
            Math.abs(uv.getY(j) + position.getY(j) - 0.5) < 0.0001)
})

test('The cabin mirror follows heading without dipping in reverse and supports low quality', () =>
{
    const { render, calls, game, driving } = fixture()
    game.quality.level = 1
    driving.reversing = true
    driving.yaw = Math.PI / 2
    driving.forward.set(-1, 0, 0)
    render()
    const { camera, target } = calls[0]
    const direction = camera.getWorldDirection(new Vector3())
    assert.ok(direction.x > 0.99 && direction.y > -0.1)
    assert.equal(target.width, 224)
})

test('A failed mirror render restores the cockpit, exterior and active framebuffer', () =>
{
    const { renderer, render, driving, game } = fixture()
    renderer.render = () => { throw Error('render failed') }
    assert.throws(render, /render failed/)
    assert.equal(renderer.target, 'main')
    assert.equal(driving.cockpit.root.visible, true)
    assert.equal(game.visualVehicle.parts.chassis.visible, false)
})

test('The cabin mirror stays in frame on portrait and landscape screens', () =>
{
    const { mirror } = fixture()
    for(const aspect of [390 / 780, 1, 16 / 9, 21 / 9])
    {
        const camera = new PerspectiveCamera(aspect < 1 ? 81 : 64, aspect, 0.035, 100)
        camera.rotation.x = -0.09
        camera.updateMatrixWorld()
        mirror.layout(camera, 0)
        mirror.root.updateMatrixWorld()
        const { group, glass } = mirror.display
        const { position } = glass.geometry.attributes
        for(let i = 0; i < position.count; i++)
        {
            const point = new Vector3().fromBufferAttribute(position, i)
                .applyMatrix4(group.matrixWorld).project(camera)
            assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1)
        }
    }
})

test('The cabin mirror camera and glass follow full chassis roll and inversion', () =>
{
    const { render, calls, driving, game, mirror } = fixture()
    const carToCamera = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2)
    const flipped = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI).multiply(carToCamera)
    driving.orientation = flipped
    render()
    const { camera } = calls[0]
    const direction = camera.getWorldDirection(new Vector3())
    const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion)
    assert.ok(direction.x < -0.99)
    assert.ok(up.y < -0.95)
    assert.ok(Math.abs(camera.position.x - (4 - 1.48)) < 1e-5)
    assert.ok(Math.abs(camera.position.y - (1 + 0.12)) < 1e-5)

    // Verify mirror glass stays inside the camera frustum when cabin and camera share a rolled/flipped attitude.
    const root = new Group()
    root.scale.setScalar(0.653)
    root.add(mirror.root)
    const viewCamera = new PerspectiveCamera(64, 16 / 9, 0.035, 100)
    const look = new Quaternion().setFromEuler(new Euler(-0.09, 0, 0, 'YXZ'))
    for(const angle of [Math.PI / 4, Math.PI])
    {
        const orientation = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), angle).multiply(carToCamera)
        root.quaternion.copy(orientation)
        viewCamera.quaternion.copy(orientation).multiply(look)
        viewCamera.updateMatrixWorld()
        mirror.layout(viewCamera, 0)
        root.updateMatrixWorld(true)
        const { group, glass } = mirror.display
        const { position } = glass.geometry.attributes
        for(let i = 0; i < position.count; i++)
        {
            const point = new Vector3().fromBufferAttribute(position, i)
                .applyMatrix4(group.matrixWorld).project(viewCamera)
            assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1)
        }
    }
})
