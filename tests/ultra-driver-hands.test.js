import assert from 'node:assert/strict'
import test from 'node:test'
import { Group } from 'three/webgpu'
import { UltraDriverHands, ultraGripPose } from '../sources/Game/Vehicles/UltraDriverHands.js'

test('both gloves stay on the rim for small inputs and regrip separately on full lock', () =>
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
            assert.ok(Math.abs(pose.angle - ultraGripPose(turn + .005, side).angle) < .01)
            assert.ok(pose.release >= 0 && pose.release <= 1)
        }
    }
    assert.ok(ultraGripPose(.9, -1).release > 0)
    assert.equal(ultraGripPose(.9, 1).release, 0)
    assert.ok(ultraGripPose(-.9, 1).release > 0)
    assert.equal(ultraGripPose(-.9, -1).release, 0)
})

test('gloves are cockpit-local, hidden by default and disposed with their parent rig', () =>
{
    const chassis = new Group()
    const hands = new UltraDriverHands(chassis)
    assert.equal(chassis.getObjectByName('ultraDriverHands'), hands.group)
    assert.equal(hands.group.visible, false)
    hands.visible = true
    hands.update(0)
    const left = hands.hands[0].grip.position.clone()
    hands.update(.4)
    assert.ok(hands.hands[0].grip.position.distanceTo(left) > .03)
    assert.ok(hands.hands.every(({ grip, sleeve }) => grip.quaternion.toArray().every(Number.isFinite) && sleeve.scale.y > 0))
    hands.visible = false
    assert.equal(hands.group.visible, false)
    hands.dispose()
    assert.equal(chassis.getObjectByName('ultraDriverHands'), undefined)
})
