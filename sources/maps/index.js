import { MapManager } from '../world/map/MapManager.ts'
import { classic } from './classic/index.js'

export function createMapManager()
{
    const manager = new MapManager(classic.manifest.id)
    manager.register(classic)
    return manager
}
