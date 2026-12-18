import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three/webgpu'
import { UltraMirrors } from '../sources/Game/Vehicles/UltraMirrors.js'

function fixture()
{
    const chassis = new Group()
    const left = new Mesh(new PlaneGeometry(.12,.06), new MeshBasicMaterial())
    const right = new Mesh(left.geometry, left.material)
    left.name = 'carRearviewMirror_2_CHROME_Logo_0'
    right.name = 'carRearviewMirror_1_CHROME_Logo_0'
    left.position.z = -.72
    right.position.z = .72
    left.rotation.y = right.rotation.y = -Math.PI / 2
    const frame = new Mesh(new PlaneGeometry(.149, .034), new MeshBasicMaterial())
    frame.name = 'carInternal_Frame_lambert2_phong21_0'
    frame.rotation.y = -Math.PI / 2
    frame.position.set(.193203, -.1384, 0)
    const originalFrame = frame.geometry
    chassis.add(left, right, frame)
    const initialMaterial = left.material, initialGeometry = left.geometry
    const mirrors = new UltraMirrors(chassis)
    const calls = []
    const renderer = {
        activeTarget: Symbol('main'), getRenderTarget() { return this.activeTarget },
        setRenderTarget(target) { this.activeTarget = target },
        render(_, camera) {
            assert.equal(chassis.visible, false)
            calls.push({ camera, target: this.activeTarget })
        }
    }
    const game = {
        ticker: { elapsed: 0 }, quality: { level: 0 }, scene: {}, rendering: { renderer },
        physicalVehicle: { renderPose: { position: new Vector3(4,1,8), quaternion: new Quaternion() } }
    }
    return { chassis, left, right, frame, originalFrame, initialMaterial, initialGeometry, mirrors, calls, renderer, game }
}

test('Ultra adds one cabin mirror and maps the original left lens, never the right', () =>
{
    const { mirrors, game, left, right, frame, originalFrame, calls, initialMaterial, initialGeometry, chassis, renderer } = fixture()
    const before = renderer.activeTarget
    const [ center, side ] = mirrors.feeds
    assert.equal(side.glass, left)
    assert.equal(center.mount.visible, false)
    assert.equal(frame.geometry, originalFrame)
    mirrors.render(game)
    assert.equal(calls.length, 0)
    mirrors.active = true
    assert.ok(center.mount.visible)
    mirrors.render(game)
    assert.deepEqual(calls.map(call => call.target), [ center.target ])
    game.ticker.elapsed = 1 / 60
    mirrors.render(game)
    mirrors.render(game)
    assert.deepEqual(calls.map(call => call.target), [center.target, side.target])
    assert.equal(renderer.activeTarget, before)
    assert.ok(chassis.visible)
    assert.ok(center.glass.visible)
    assert.equal(frame.geometry, center.housing)
    assert.equal(center.glass.geometry.getAttribute('position').count, 6)
    assert.equal(left.material.map, side.target.texture)
    assert.equal(right.material, initialMaterial)
    assert.equal(right.geometry, initialGeometry)
    assert.ok(center.camera.getWorldDirection(new Vector3()).x < -.98)
    const { x, z } = side.camera.getWorldDirection(new Vector3())
    assert.ok(x < -.95 && z < -.17)
    assert.ok(side.camera.position.z < center.camera.position.z)
    const uv = side.geometry.getAttribute('uv')
    assert.ok(uv.getX(0) > uv.getX(1))

    mirrors.active = false
    assert.equal(left.material, initialMaterial)
    assert.equal(left.geometry, initialGeometry)
    assert.equal(center.mount.visible, false)
    assert.equal(frame.geometry, originalFrame)
    mirrors.dispose()
    assert.equal(chassis.getObjectByName('ultraInteriorMirror'), undefined)
})

test('Ultra mirror low-quality passes use half-size targets and restore state on failure', () =>
{
    const { game, mirrors, calls, renderer, chassis } = fixture()
    mirrors.active = true
    game.quality.level = 1
    const active = renderer.activeTarget
    mirrors.render(game)
    assert.equal(calls[0].target.width, 128)
    game.ticker.elapsed = .016
    renderer.render = () => { throw Error('render failed') }
    assert.throws(() => mirrors.render(game), /render failed/)
    assert.equal(renderer.activeTarget, active)
    assert.ok(chassis.visible)
    game.ticker.elapsed = .15
    assert.doesNotThrow(() => mirrors.render(game))
})
