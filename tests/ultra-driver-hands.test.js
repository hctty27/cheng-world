import assert from 'node:assert/strict'
import test from 'node:test'
import { Group } from 'three/webgpu'
import { UltraDriverHands, ultraGripPose } from '../sources/Game/Vehicles/UltraDriverHands.js'

test('both hands stay on the rim for small inputs and regrip separately on full lock', () =>
{
    for(const side of [-1, 1])
    {
        const atRest = ultraGripPose(0, side)
        assert.deepEqual(ultraGripPose(NaN, side), atRest)
        assert.equal(ultraGripPose(.4, side).release, 0)
        assert.ok(Math.abs(ultraGripPose(.4, side).angle - atRest.angle - .4) < 1e-9)
        assert.equal(ultraGripPose(2.7, side).release, 0)
        assert.equal(ultraGripPose(-2.7, side).release, 0)
        for(let turn = -2.7; turn < 2.7; turn += .005)
        {
            const pose = ultraGripPose(turn, side)
            assert.ok(Math.abs(pose.angle - ultraGripPose(turn + .005, side).angle) < .017)
            assert.ok(pose.release >= 0 && pose.release <= 1)
        }
    }
    // No point in either direction has both palms off the rim.
    for(let turn = -2.7; turn <= 2.7; turn += .005)
    {
        const left = ultraGripPose(turn, -1), right = ultraGripPose(turn, 1)
        assert.equal(left.release * right.release, 0)
        assert.ok(Math.cos(left.angle) < 0 && Math.cos(right.angle) > 0)
    }
    assert.ok(ultraGripPose(.9, -1).release > 0)
    assert.equal(ultraGripPose(.9, 1).release, 0)
    assert.ok(ultraGripPose(-.9, 1).release > 0)
    assert.equal(ultraGripPose(-.9, -1).release, 0)
    assert.ok(ultraGripPose(1.8, 1).release > 0)
    assert.equal(ultraGripPose(1.8, -1).release, 0)
})

test('hands are cockpit-local, hidden by default and disposed with their parent rig', () =>
{
    const chassis = new Group()
    const hands = new UltraDriverHands(chassis)
    assert.equal(chassis.getObjectByName('ultraDriverHands'), hands.group)
    assert.equal(hands.group.visible, false)
    const leftWatch = chassis.getObjectByName('ultraLeftWristWatch')
    assert.equal(hands.hands[0].watch, leftWatch)
    assert.equal(hands.hands[1].watch, null)
    for(const { grip } of hands.hands)
    {
        const { position, normal, color } = grip.children[0].geometry.attributes
        assert.ok(position.count > 500 && position.count < 30000)
        assert.equal(normal.count, position.count)
        assert.equal(color.count, position.count)
        assert.ok(normal.array.every(Number.isFinite))
    }
    hands.visible = true
    hands.update(0)
    const left = hands.hands[0].grip.position.clone()
    const oldWatch = leftWatch.position.clone()
    hands.update(.4)
    assert.ok(hands.hands[0].grip.position.distanceTo(left) > .03)
    assert.ok(leftWatch.position.distanceTo(oldWatch) > .02)
    assert.ok(hands.hands.every(({ grip, sleeve }) => grip.quaternion.toArray().every(Number.isFinite) && sleeve.scale.y > 0))
    hands.visible = false
    assert.equal(hands.group.visible, false)
    hands.dispose()
    assert.equal(chassis.getObjectByName('ultraDriverHands'), undefined)
    assert.equal(chassis.getObjectByName('ultraLeftWristWatch'), undefined)
})
