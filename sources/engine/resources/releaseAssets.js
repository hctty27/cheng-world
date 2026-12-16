// Release at the owner's lifetime boundary. Shared model clones may still use
// these materials while a map is running, so cache hits never dispose them.
export function releaseAssets(assets, shared = new Set()) {
    const owned = new Set()
    function collect(value) {
        if (value?.dispose && !shared.has(value)) owned.add(value)
    }
    for (const asset of assets) {
        if (asset?.isTexture) collect(asset)
        const roots = asset.scenes ?? [asset.scene ?? asset]
        for (const root of roots) root.traverse?.(node => {
            if (node.isInstancedMesh) collect(node)
            collect(node.geometry)
            collect(node.skeleton)
            if (!node.material) return
            for (const material of [node.material].flat()) {
                if (!material || shared.has(material) || owned.has(material)) continue
                for (const field of Object.values(material)) if (field?.isTexture) collect(field)
                collect(material)
            }
        })
    }
    for (const value of owned) value.dispose()
    return owned.size
}
