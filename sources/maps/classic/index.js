import { addMill } from './windmill.js'
import { classicArtwork } from './artwork.js'
import { buildRidge } from './ridgeMesh.js'
import { woodland } from './ridge.js'
import { DoubleSide, Mesh, Object3D } from 'three/webgpu'
import { attribute } from 'three/tsl'
import { MeshDefaultMaterial } from '../../Game/Materials/MeshDefaultMaterial.js'
import { buildPier } from './pier.js'
import { classicEnvironment } from './environment.ts'
import { World } from '../../Game/World/World.js'
import { Terrain } from '../../Game/Terrain.js'
import { classicSpawns } from './spawns.js'
import { classicManifest } from './manifest.ts'
import { classicResources } from './resources.js'

export const classic = {
    manifest: classicManifest,
    resources: classicResources,

    createEnvironment(game)
    {
        return classicEnvironment(() => game.world?.waterSurface)
    },

    createRespawns(resources, defaultName)
    {
        return classicSpawns(resources.respawnsReferencesModel.scene.children, defaultName)
    },

    createWorld(game)
    {
        return new World(game)
    },

    createTerrain(game)
    {
        return new Terrain(game, classicManifest.terrainSize, classicManifest.subdivisions)
    },

    mount(world)
    {
        // Extend the existing instanced foliage before World creates its tree batches.
        const trees = woodland()
        for(const {x,y,z,species,scale,angle} of trees) {
            const marker = new Object3D()
            marker.position.set(x,y,z)
            marker.rotation.y = angle
            marker.scale.setScalar(scale)
            world.game.resources[species+'TreesReferencesModel'].scene.add(marker)
            marker.updateMatrixWorld()
        }
        world.step(1)
        const ridge = buildRidge()
        const material = new MeshDefaultMaterial({
            colorNode: attribute('ridgeTint','vec3'), side: DoubleSide, hasLightBounce: false
        })
        addMill(world.game,material)
        for(const key of ['land','road','trim']) {
            const piece = new Mesh(ridge[key],material)
            piece.name = 'Ridge ' + key
            piece.castShadow = piece.receiveShadow = true
            world.game.scene.add(piece)
        }
        world.game.physics.getPhysical({type:'fixed',friction:.2,colliders:ridge.colliders})
        const { geometry, colliders, centers } = buildPier()
        world.game.map.artwork = classicArtwork(ridge.land, trees, centers)
        const mesh = new Mesh(geometry, new MeshDefaultMaterial({ colorNode: attribute('pierTint', 'vec3') }))
        mesh.castShadow = mesh.receiveShadow = true
        mesh.name = 'South Pier'
        world.game.scene.add(mesh)
        world.game.physics.getPhysical({ type: 'fixed', friction: 0.2, colliders })
    },

    reset(world)
    {
        // Explosive crates
        if(world.explosiveCrates)
            world.explosiveCrates.reset()

        // Bowling
        if(world.areas.bowling)
            world.areas.bowling.restart()

        // Cookie
        if(world.areas.cookie)
            world.areas.cookie.cookies.instancedGroup.needsUpdate = true

        // Toilet
        if(world.areas.toilet)
            world.areas.toilet.cabin.down = false

        // Social
        if(world.areas.social)
        {
            world.areas.social.statue.down = false
            world.areas.social.fans.instancedGroup.needsUpdate = true
        }

        // Benches
        if(world.benches)
            world.benches.instancedGroup.needsUpdate = true

        // Fences
        if(world.fences)
            world.fences.instancedGroup.needsUpdate = true

        // Bricks
        if(world.bricks)
            world.bricks.instancedGroup.needsUpdate = true

        // Lanterns
        if(world.lanterns)
            world.lanterns.instancedGroup.needsUpdate = true
    }
}
