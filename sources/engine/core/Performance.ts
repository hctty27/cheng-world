export function mobileDevice(agent: string, touchPoints = 0) {
    return /Mobi|Android|iPhone|iPad|iPod/i.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1)
}

export function pixelLimit(mobile: boolean, low: boolean) {
    return mobile ? (low ? 1 : 1.5) : (low ? 1.25 : 2)
}

interface Renderer {
    backend: { isWebGPUBackend?: boolean }
    info: {
        render: { drawCalls: number, triangles: number }
        memory: { geometries: number, textures: number, total?: number }
    }
    getPixelRatio(): number
}

export function monitor(renderer: Renderer, extra: () => string = () => '') {
    if (!/stats/i.test(location.hash)) return
    const panel = document.createElement('pre')
    panel.id = 'performance-stats'
    panel.style.cssText = 'position:fixed;z-index:2147483647;bottom:24%;left:8px;pointer-events:none;background:#071b27e6;color:#dbfff5;padding:9px 12px;border-radius:10px;font:12px/1.6 monospace'
    document.body.append(panel)
    let start = performance.now(), frames = 0
    return {
        update(now = performance.now()) {
            frames++
            const elapsed = now - start
            if (elapsed < 500) return
            const { render, memory } = renderer.info
            const size = memory.total == null ? 'n/a' : (memory.total / 1048576).toFixed(1) + ' MiB'
            panel.textContent = [
                (renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2') + ' · ' + Math.round(frames * 1000 / elapsed) + ' FPS · ' + renderer.getPixelRatio().toFixed(2) + 'x',
                render.drawCalls + ' draws · ' + render.triangles.toLocaleString() + ' tris',
                memory.geometries + ' geometries · ' + memory.textures + ' textures',
                'GPU tracked: ' + size, extra()
            ].filter(Boolean).join('\n')
            frames = 0
            start = now
        },
        dispose() { panel.remove() }
    }
}
