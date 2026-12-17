import * as THREE from 'three/webgpu'

export class Respawns
{
    constructor(markers, defaultName, spawnHeight)
    {
        this.defaultName = defaultName

        this.setItems(markers, spawnHeight)
    }

    setItems(markers, spawnHeight)
    {
        this.items = new Map()

        for(const child of markers)
        {
            child.rotation.reorder('YXZ')

            let name = child.name.replace(/^respawn(.+)$/i, '$1')

            name = name.charAt(0).toLowerCase() + name.slice(1)

            if(this.items.has(name))
                throw new Error('Duplicate spawn point ' + name)

            const item = {
                name: name,
                position: new THREE.Vector3(
                    child.position.x,
                    spawnHeight ?? child.position.y,
                    child.position.z
                ),
                rotation: child.rotation.y
            }

            this.items.set(name, item)
        }
    }

    getByName(name)
    {
        return this.items.get(name)
    }

    getDefault()
    {
        return this.items.get(this.defaultName)
    }

    getClosest(position, accept = null)
    {
        let closestItem = null
        let closestDistance = Infinity

        this.items.forEach((item) =>
        {
            if(accept && !accept(item)) return
            const distance = Math.hypot(item.position.x - position.x, item.position.z - position.z)

            if(distance < closestDistance)
            {
                closestDistance = distance
                closestItem = item
            }
        })

        return closestItem
    }
}
