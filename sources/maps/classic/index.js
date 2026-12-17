import { grove, eastHeight } from './festival/layout.js'
import { mountFestival } from './festival/visit.js'
import { dressVerge } from './roadside.js'
import { addMill } from './windmill.js'
import { classicArtwork } from './artwork.js'
import { buildRidge } from './ridgeMesh.js'
import { woodland } from './ridge.js'
import { DoubleSide, Mesh, Object3D } from 'three/webgpu'
import { attribute } from 'three/tsl'
import { MeshDefaultMaterial } from '../../Game/Materials/MeshDefaultMaterial.js'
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
        let storage
        try { storage=window.localStorage } catch { /* Session only. */ }
        return classicSpawns(resources.respawnsReferencesModel.scene.children, defaultName, storage)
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
        const eastTrees = grove.map(([x,z,species,scale]) => ({
            x,z,species,scale,y:eastHeight(x,z)-.14,angle:z
        }))
        dressVerge(world.game.resources)
        for(const {x,y,z,species,scale,angle} of [...trees,...eastTrees]) {
            const marker = new Object3D()
            marker.position.set(x,y,z)
            marker.rotation.y = angle
            marker.scale.setScalar(scale)
            world.game.resources[species+'TreesReferencesModel'].scene.add(marker)
            marker.updateMatrixWorld()
        }
        world.game.respawns.onDiscovery = side => {
            const note=document.createElement('div')
            note.setAttribute('role','status')
            note.className='island-discovery'
            note.textContent=side==='west'
                ? world.game.i18n.t('map.discovered.west')
                : world.game.i18n.t('map.discovered.east')
            document.body.append(note)
            setTimeout(()=>note.remove(),4200)
        }
        world.step(1)
        const ridge = buildRidge()
        const material = new MeshDefaultMaterial({
            colorNode: attribute('ridgeTint','vec3'), side: DoubleSide, hasLightBounce: false
        })
        const lanterns = new Mesh(ridge.lamps,new MeshDefaultMaterial({
            colorNode: attribute('ridgeTint','vec3'), unlitMix:.96, hasLightBounce:false
        }))
        lanterns.name = 'West Bay lanterns'
        world.game.scene.add(lanterns)
        addMill(world.game,material)
        for(const key of ['land','crests','road','trim']) {
            const piece = new Mesh(ridge[key],key==='road' ? world.scenery.road.material : material)
            piece.name = 'Ridge ' + key
            piece.castShadow = piece.receiveShadow = true
            world.game.scene.add(piece)
        }
        world.game.physics.getPhysical({type:'fixed',friction:.2,colliders:ridge.colliders})
        const winter = mountFestival(world.game, material, lanterns.material)
        world.game.map.artwork = classicArtwork(ridge.land, trees, winter)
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
