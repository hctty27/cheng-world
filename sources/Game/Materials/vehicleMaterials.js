// Different manufacturers' models can share authored names such as
// "CarPaint" and "Windows" without sharing their paint or glazing. Reuse
// converted materials by source identity instead of leaking them across cars.
export function updateVehicleMaterials(object, cache, convert)
{
    object.traverse(child =>
    {
        if(!child.isMesh) return
        const resolve = source =>
        {
            if(source.userData.prevent) return source
            if(!cache.has(source)) cache.set(source, convert(source))
            return cache.get(source)
        }
        child.material = Array.isArray(child.material) ? child.material.map(resolve) : resolve(child.material)
    })
}
