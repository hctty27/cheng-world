import * as THREE from 'three/webgpu'
import { mix, texture, uniform, uv } from 'three/tsl'

// These GLB atlases can be GPU-compressed. Keep the original sampler for
// English and for the controller icons, and draw only the translated regions.
export function localizedTexture(i18n, original, draw, region = 1)
{
    const canvas = document.createElement('canvas')
    canvas.width = original.image.width * 2
    canvas.height = original.image.height * 2
    const context = canvas.getContext('2d')
    context.scale(2, 2)
    const translated = new THREE.CanvasTexture(canvas)
    translated.flipY = false
    const enabled = uniform(0)
    const update = () =>
    {
        enabled.value = i18n.language === 'en' ? 0 : 1
        if(!enabled.value)
            return
        context.fillStyle = '#000'
        context.fillRect(0, 0, canvas.width / 2, canvas.height / 2)
        context.textBaseline = 'middle'
        context.fillStyle = '#fff'
        draw(context, canvas.width / 2, canvas.height / 2)
        translated.needsUpdate = true
    }
    i18n.events.on('change', update)
    update()

    return mix(texture(original), texture(translated), enabled.mul(region))
}

export function boardTexture(i18n, material)
{
    if(material.name === 'blackboardLabels')
    {
        // Left half holds five words, the right half holds the original icons.
        return localizedTexture(i18n, material.map, (context, width, height) =>
        {
            context.font = '700 34px sans-serif'
            const keys = [ 'nav.next', 'nav.previous', 'nav.open', 'controls.quit', 'controls.scroll' ]
            keys.forEach((key, i) => context.fillText(i18n.t(key), 3, height * (i + 0.5) / 5, width * 0.47))
        }, uv().x.lessThan(0.5).select(1, 0))
    }

    return localizedTexture(i18n, material.map, (context, width, height) =>
    {
        context.textAlign = 'center'
        context.font = '700 21px sans-serif'
        context.fillText(i18n.t('projects.awards'), width / 2, height * 0.25)
        context.fillText(i18n.t('projects.with'), 38, height * 0.75, 72)
        context.fillText(i18n.t('projects.role'), 124, height * 0.75, 70)
        context.fillText(i18n.t('projects.at'), 191, height * 0.75, 42)
    })
}
