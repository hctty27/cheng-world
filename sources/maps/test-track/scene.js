import { releaseAssets } from '../../engine/resources/releaseAssets.js'
import * as T from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { ChunkStream } from '../../world/chunks/ChunkStream.ts'
import { bindStatic, terrainTile, tileSize } from './layout.js'

function meshOf(data, material) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.BufferAttribute(data.vertices, 3))
    geometry.setIndex(new T.BufferAttribute(data.indices, 1))
    geometry.computeVertexNormals()
    return new T.Mesh(geometry, material)
}

function instances(parent, shape, material, transforms) {
    const mesh = new T.InstancedMesh(shape, material, transforms.length)
    const obj = new T.Object3D()
    transforms.forEach(([x,y,z,w,h,d,yaw = 0], i) => {
        obj.position.set(x,y,z)
        obj.scale.set(w,h,d)
        obj.rotation.y = yaw
        obj.updateMatrix()
        mesh.setMatrixAt(i, obj.matrix)
    })
    parent.add(mesh)
}

const paint = color => new T.MeshStandardMaterial({ color, roughness: 0.8 })
const box = () => new T.BoxGeometry()

function release(root, shared) {
    releaseAssets([root], shared)
    root.removeFromParent()
}

export function makeStream(game, scene) {
    // The stream owns the common meshes' resources, each tile owns only its
    // terrain buffer and instance transforms.
    const ground = paint(0x99b983), canopy = paint(0x287363), bark = paint(0x775a42)
    const close = new T.ConeGeometry(1,1,8), distant = new T.ConeGeometry(1,1,4), trunk = box()
    const shared = new Set([ground, canopy, bark, close, distant, trunk])
    const stream = new ChunkStream(tileSize, (i, j, detail) => {
        const near = detail === 'near'
        const grid = terrainTile(i,j,detail)
        const group = new T.Group()
        group.add(meshOf(grid, ground))
        const trees = [], trunks = []
        // Fixed seed per tile keeps trees stationary during detail changes.
        let seed = (i * 73856093 ^ j * 19349663) >>> 0
        const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
        for (let n = 0; n < 20; n++) {
            const x = (i + random()) * tileSize, z = (j + random()) * tileSize
            const h = 3 + random() * 7
            // Leave both road corridors and the loops clear.
            const inside = Math.abs(x) < 176 && Math.abs(z) < 146
            if (inside && (Math.abs(x) < 16 || Math.abs(z) < 16 ||
                (x*z < 0 && (Math.abs(x) > 116 || Math.abs(z) > 88)))) continue
            const y = grid.sample(x,z)
            trees.push([x,y+h*0.53,z,h*0.24,h,h*0.24])
            if (near) trunks.push([x,y+h*0.12,z,0.4,h*0.24,0.4])
        }
        if (trees.length) instances(group, near ? close : distant,canopy,trees)
        if (trunks.length) instances(group, trunk,bark,trunks)
        try {
            const remove = near ? bindStatic(game, grid) : null
            scene.add(group)
            return { grid, dispose() { remove?.(); release(group,shared) } }
        } catch (error) {
            release(group,shared)
            throw error
        }
    })
    return {
        get count() { return stream.count },
        update: stream.update.bind(stream),
        at: stream.at.bind(stream),
        dispose() {
            stream.dispose()
            shared.forEach(resource => resource.dispose())
            shared.clear()
        }
    }
}

export function buildScene(scene, road) {
    scene.background = new T.Color(0xc6e4f4)
    scene.fog = new T.Fog(0xc6e4f4, 75, 185)
    // A distant, low-poly ridgeline and a few banks of cloud behind the track.
    const peaks = [], clouds = []
    for (let i = 0; i < 64; i++) {
        const a = Math.PI * i / 32
        const radius = 285 + 30 * Math.sin(7*a)
        peaks.push([radius*Math.cos(a), 15, radius*Math.sin(a), 81, 78 + 47*Math.sin(11*a), 81, a])
        if (i%6 === 0) clouds.push([180*Math.cos(a), 36+7*Math.sin(5*a), 180*Math.sin(a), 25, 3, 37, -a])
    }
    const distant = new T.MeshBasicMaterial({color:0x97bdc9, fog:true})
    instances(scene, new T.ConeGeometry(1,1,7),distant,peaks)
    instances(scene, new T.IcosahedronGeometry(1,1),new T.MeshBasicMaterial({color:0xe5f5fd, fog:false}),clouds)
    const sun = new T.DirectionalLight(0xffe7bc, 2.25)
    sun.position.set(-35,50,22)
    scene.add(new T.HemisphereLight(0xe4f6ff,0xb4be98,1.94),sun)
    scene.add(meshOf(road, paint(0x394452)))
    // Markings follow the exact ribbon slope, including the bridge ramps.
    function strip(offset, width, color, dashed = false, lift = 0.026) {
        const vertices = [], indices = []
        const count = road.centers.length
        road.centers.forEach((p,i) => {
            for (const sign of [-1,1]) {
                const v = p.clone().addScaledVector(road.normals[i], offset + sign * width / 2)
                vertices.push(v.x, v.y + lift, v.z)
            }
            const a = 2*i, b = (a+2) % (2*count)
            if (!dashed || i%5 < 2) indices.push(a,a+1,b,b,a+1,b+1)
        })
        scene.add(meshOf({ vertices: new Float32Array(vertices), indices: new Uint32Array(indices) },
            new T.MeshBasicMaterial({ color })))
    }
    strip(0,0.14,0xffdb79,true)
    const posts = [], caps = [], supports = []
    for (const sign of [-1,1]) {
        strip(5.55*sign,0.16,0xfff9e6)
        strip(5.91*sign,0.18,0xff8243)
        for (let i = 0; i < road.centers.length; i += 4) {
            const p = road.centers[i].clone().addScaledVector(road.normals[i],6.35*sign)
            posts.push([p.x,p.y+0.47,p.z,0.14,1.04,0.14])
            caps.push([p.x,p.y+0.94,p.z,0.18,0.23,0.18])
        }
        for (const x of [-64,-40,-16,16,40,64]) {
            const y = road.heightAt({x,y:12,z:0})
            supports.push([x,y/2-0.14,sign*4,1.8,y+0.26,1.8])
        }
    }
    instances(scene,box(),paint(0xf5f0dc),posts)
    instances(scene,box(),paint(0xe45620),caps)
    instances(scene,box(),paint(0x87939a),supports)
    // Close the sides of the elevated deck.
    for (const sign of [-1,1]) {
        const edge = [], faces = []
        road.centers.forEach((p,i) => {
            const q = p.clone().addScaledVector(road.normals[i],6*sign)
            edge.push(q.x,q.y,q.z,q.x,q.y-0.34,q.z)
            const a = 2*i, b = (a+2) % (2*road.centers.length)
            faces.push(a,a+1,b,b,a+1,b+1)
        })
        const edgeMat = paint(0x607585)
        edgeMat.side = T.DoubleSide
        scene.add(meshOf({vertices:new Float32Array(edge),indices:new Uint32Array(faces)},edgeMat))
    }
    // Keep the bridge underside visible from below.
    const deck = meshOf(road,paint(0x65727d))
    deck.material.side = T.BackSide
    deck.position.y = -0.34
    scene.add(deck)
    const car = new T.Group()
    const part = (x,y,z,w,h,d,color,r=0.04) => {
        const mesh = new T.Mesh(new RoundedBoxGeometry(w,h,d,2,r),paint(color))
        mesh.position.set(x,y,z)
        car.add(mesh)
        return mesh
    }
    part(0,-0.54,0,3.28,0.52,1.32,0xf25623,0.18)
    part(-0.12,-0.22,0,1.86,0.44,1.14,0x193246,0.21)
    part(-0.17,-0.018,0,1.08,0.058,1,0xf46b28)
    part(-1.62,-0.5,0,0.06,0.16,1.19,0x192735)
    part(-1.655,-0.48,0,0.03,0.052,1.1,0xff2815).material.emissive.setHex(0xff1a00)
    part(-1.51,-0.29,0,0.21,0.06,1.28,0x243441)
    for (const sign of [-1,1]) part(1.61,-0.47,sign*0.41,0.08,0.09,0.35,0xffecc6)
    const wheels = []
    for (const x of [1,-1]) for (const z of [0.563,-0.563]) {
        const tire = new T.Mesh(new T.CylinderGeometry(0.24,0.24,0.21,18),paint(0x18232d))
        tire.rotation.x = Math.PI/2
        tire.position.set(x,-0.74,z)
        wheels.push(tire)
        car.add(tire)
    }
    const shade = new T.Mesh(new T.CircleGeometry(1,32), new T.MeshBasicMaterial({
        color: 0x102130, transparent: true, opacity: 0.35, depthWrite: false
    }))
    shade.geometry.rotateX(-Math.PI / 2)
    shade.scale.set(2.02,1,0.92)
    scene.add(car,shade)
    return {car, shade, wheels, dispose: () => release(scene)}
}
