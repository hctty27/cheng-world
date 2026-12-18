import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { mountUltraDisplay } from '../sources/Game/Vehicles/ultraDisplayMount.js'

test('Raised Ultra glass aligns all view rays with the real surface while retaining an even border', () =>
{
    const eye = new Vector3(-.08, -.19, -.26)
    for(const { center, width, height, tilt, inset, clearance } of [
        { center: [ .3569, -.3505, .0019 ], width: .2368, height: .1561, tilt: -.26, inset: .0055, clearance: .0095 },
        { center: [ .1932, -.1384, 0 ], width: .1532, height: .0374, tilt: 0, inset: .0025, clearance: .0032 }
    ])
    {
        const mounted = mountUltraDisplay({ center, width, height, tilt, inset, clearance })
        const forward = new Vector3(Math.cos(tilt), Math.sin(tilt), 0)
        const up = new Vector3(-Math.sin(tilt), Math.cos(tilt), 0)
        const right = new Vector3(0, 0, 1)
        const face = new Vector3(...center), surface = new Vector3(...mounted.center)
        assert.ok(Math.abs(forward.dot(face.clone().sub(surface)) - clearance) < 1e-12)
        assert.ok(surface.z < face.z)
        for(const i of [ -1, 1 ])
        for(const j of [ -1, 1 ])
        {
            const before = face.clone().addScaledVector(right, i * (width / 2 - inset))
                .addScaledVector(up, j * (height / 2 - inset)).sub(eye)
            const after = surface.clone().addScaledVector(right, i * mounted.width / 2)
                .addScaledVector(up, j * mounted.height / 2).sub(eye)
            assert.ok(before.normalize().distanceTo(after.normalize()) < 1e-12)
        }
    }
})
