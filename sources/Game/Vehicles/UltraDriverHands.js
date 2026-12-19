import * as THREE from 'three/webgpu'
import { referenceForearm, referenceHandGeometry, referenceSkinColor, referenceWatch } from './ReferenceHand.js'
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

export class UltraDriverHands
{
    constructor(chassis)
    {
        this.group = new THREE.Group()
        this.group.name = 'ultraDriverHands'
        this.group.visible = false
        chassis.add(this.group)
        this.skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82 })
        this.armSkin = new THREE.MeshStandardMaterial({ color: referenceSkinColor, roughness: .82 })
        this.forearmGeometry = referenceForearm()
        this.radial = new THREE.Vector3()
        this.tangent = new THREE.Vector3()
        this.inward = new THREE.Vector3()
        this.axis = new THREE.Vector3()
        this.rig = new THREE.Matrix4()
        this.wrist = new THREE.Vector3()
        this.elbow = new THREE.Vector3()
        this.armFront = new THREE.Vector3()
        this.armRight = new THREE.Vector3()
        this.hands = [-1, 1].map(side =>
        {
            const grip = new THREE.Group()
            grip.name = side < 0 ? 'ultraLeftHand' : 'ultraRightHand'
            grip.add(new THREE.Mesh(referenceHandGeometry(side), this.skin))
            const sleeve = new THREE.Mesh(this.forearmGeometry, this.armSkin)
            const watch = side < 0 ? referenceWatch() : null
            this.group.add(grip, sleeve)
            if(watch) this.group.add(watch)
            return { side, grip, sleeve, watch }
        })
    }

    update(turn)
    {
        for(const { side, grip, sleeve, watch } of this.hands)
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
            this.armFront.copy(towardDriver).addScaledVector(this.axis, -towardDriver.dot(this.axis)).normalize()
            this.armRight.crossVectors(this.axis, this.armFront).normalize()
            sleeve.position.copy(this.wrist).addScaledVector(this.axis, -length * .5 + .003)
            sleeve.quaternion.setFromRotationMatrix(this.rig.makeBasis(this.armRight, this.axis, this.armFront))
            sleeve.scale.y = length + .006
            if(watch)
            {
                watch.position.copy(this.wrist).addScaledVector(this.axis, -.017)
                watch.quaternion.copy(sleeve.quaternion)
            }
        }
    }

    set visible(value)
    {
        this.group.visible = value
    }

    dispose()
    {
        this.group.removeFromParent()
        for(const { grip, watch } of this.hands)
        {
            for(const mesh of grip.children) mesh.geometry.dispose()
            if(watch)
            {
                const materials = new Set()
                for(const mesh of watch.children)
                {
                    mesh.geometry.dispose()
                    materials.add(mesh.material)
                }
                materials.forEach(material => material.dispose())
            }
        }
        this.forearmGeometry.dispose()
        this.skin.dispose()
        this.armSkin.dispose()
    }
}
