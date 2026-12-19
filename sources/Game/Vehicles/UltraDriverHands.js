import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ultraSteeringAxis, ultraSteeringCenter } from './UltraSteering.js'

const { smoothstep } = THREE.MathUtils
const towardDriver = ultraSteeringAxis
const wheelUp = new THREE.Vector3(towardDriver.y, -towardDriver.x, 0)
const wheelRight = new THREE.Vector3(0, 0, 1)
const center = new THREE.Vector3(...ultraSteeringCenter)

// World angles stay continuous; the wheel remains on its original steering
// telemetry. The lower hand lets go first, then the upper hand re-grips.
export function ultraGripPose(angle, side)
{
    const turn = Number.isFinite(angle) ? THREE.MathUtils.clamp(angle, -2.7, 2.7) : 0
    const magnitude = Math.abs(turn)
    const lowerHand = side * turn < 0
    const start = lowerHand ? .72 : 1.02
    const regrip = smoothstep(magnitude, start, start + 1.28)
    return {
        angle: (side === 1 ? -.15 : Math.PI + .15) + turn - Math.sign(turn) * 1.76 * regrip,
        release: 4 * regrip * (1 - regrip)
    }
}

function ellipsoid(x, y, z, sx, sy, sz, tilt = 0)
{
    return new THREE.SphereGeometry(1, 12, 8).scale(sx, sy, sz).rotateZ(tilt).translate(x, y, z)
}

// Low-poly, rounded gloves with individual curled fingertips and a stitched
// knuckle panel. The entire pair is procedural; no texture or rig downloads.
function gloveGeometry(side)
{
    const leather = [ellipsoid(0, -.005, .024, .026, .030, .013)]
    for(let i = 0; i < 4; i++)
    {
        const x = (i - 1.5) * .012 * side
        const reach = [.027, .034, .032, .025][i]
        const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(x, .006, .024),
            new THREE.Vector3(x, .020, .020),
            new THREE.Vector3(x, reach, .008),
            new THREE.Vector3(x, reach - .004, -.006)
        ])
        leather.push(new THREE.TubeGeometry(curve, 8, .0073, 7, false))
        leather.push(ellipsoid(x, reach - .004, -.006, .0071, .008, .007))
    }
    leather.push(ellipsoid(.024 * side, -.008, .019, .009, .020, .009, -.44 * side))
    leather.push(ellipsoid(.032 * side, .004, .017, .008, .012, .008, .32 * side))
    const merged = mergeGeometries(leather)
    leather.forEach(geometry => geometry.dispose())
    return merged
}

export class UltraDriverHands
{
    constructor(chassis)
    {
        this.group = new THREE.Group()
        this.group.name = 'ultraDriverHands'
        this.group.visible = false
        chassis.add(this.group)
        this.leather = new THREE.MeshStandardMaterial({ color: '#33353a', roughness: .84 })
        this.panel = new THREE.MeshStandardMaterial({ color: '#393c42', roughness: .94 })
        this.fabric = new THREE.MeshStandardMaterial({ color: '#252930', roughness: .99 })
        this.sleeveGeometry = new THREE.CylinderGeometry(.024, .039, 1, 10)
        this.cuffGeometry = new THREE.CylinderGeometry(.0245, .027, 1, 10)
        this.radial = new THREE.Vector3()
        this.tangent = new THREE.Vector3()
        this.inward = new THREE.Vector3()
        this.axis = new THREE.Vector3()
        this.rig = new THREE.Matrix4()
        this.wrist = new THREE.Vector3()
        this.elbow = new THREE.Vector3()
        this.up = new THREE.Vector3(0, 1, 0)
        this.hands = [-1, 1].map(side =>
        {
            const grip = new THREE.Group()
            grip.name = side < 0 ? 'ultraLeftGlove' : 'ultraRightGlove'
            grip.add(
                new THREE.Mesh(gloveGeometry(side), this.leather),
                new THREE.Mesh(ellipsoid(0, -.006, .033, .020, .017, .004), this.panel)
            )
            const sleeve = new THREE.Mesh(this.sleeveGeometry, this.fabric)
            const cuff = new THREE.Mesh(this.cuffGeometry, this.leather)
            this.group.add(grip, sleeve, cuff)
            return { side, grip, sleeve, cuff }
        })
    }

    update(turn)
    {
        for(const { side, grip, sleeve, cuff } of this.hands)
        {
            const { angle, release } = ultraGripPose(turn, side)
            const horizontal = Math.cos(angle), vertical = Math.sin(angle)
            this.radial.copy(wheelRight).multiplyScalar(horizontal).addScaledVector(wheelUp, vertical)
            this.tangent.copy(wheelUp).multiplyScalar(horizontal).addScaledVector(wheelRight, -vertical)
            this.inward.copy(this.radial).negate()
            // Fit to the rim centerline, with a small correction for its flattened base.
            const wheelPoint = angle - turn
            const flat = Math.max(0, -Math.sin(wheelPoint)) ** 8
            const crown = Math.max(0, Math.sin(wheelPoint)) ** 12
            const radius = .108 - .013 * flat - .004 * crown
            grip.position.copy(center).addScaledVector(this.radial, radius + .018 * release)
                .addScaledVector(towardDriver, .035 * release)
            grip.quaternion.setFromRotationMatrix(this.rig.makeBasis(this.tangent, this.inward, towardDriver))
            this.wrist.set(0, -.033, .024).applyQuaternion(grip.quaternion).add(grip.position)
            this.elbow.copy(center).add(new THREE.Vector3(-.233, -.226, side * .111))
            this.axis.subVectors(this.wrist, this.elbow)
            const length = this.axis.length()
            this.axis.divideScalar(length)
            sleeve.position.copy(this.wrist).addScaledVector(this.axis, -length * .5)
            sleeve.quaternion.setFromUnitVectors(this.up, this.axis)
            sleeve.scale.y = length
            cuff.position.copy(this.wrist).addScaledVector(this.axis, -.013)
            cuff.quaternion.copy(sleeve.quaternion)
            cuff.scale.y = .028
        }
    }

    set visible(value)
    {
        this.group.visible = value
    }

    dispose()
    {
        this.group.removeFromParent()
        for(const { grip } of this.hands)
            for(const mesh of grip.children) mesh.geometry.dispose()
        this.sleeveGeometry.dispose()
        this.cuffGeometry.dispose()
        this.leather.dispose()
        this.panel.dispose()
        this.fabric.dispose()
    }
}
