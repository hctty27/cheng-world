import { pixelLimit } from '../engine/core/Performance.ts'
import { Events } from './Events.js'

export class Viewport
{
    constructor(domElement, quality)
    {
        this.domElement = domElement

        this.events = new Events()
        
        this.quality = quality
        this.measure()
        this.setResize()
        quality.events.on('change', () =>
        {
            this.measure()
            this.events.trigger('change')
        })
    }

    measure()
    {
        const bounding = this.domElement.getBoundingClientRect()

        this.width = bounding.width
        this.height = bounding.height
        this.ratio = this.width / this.height

        this.pixelRatioPure = window.devicePixelRatio
        this.pixelRatioMax = pixelLimit(this.quality.mobile, this.quality.level === 1)
        this.pixelRatio = Math.min(this.pixelRatioPure, this.pixelRatioMax)
    }

    setResize()
    {
        const throttleDuration = 400
        let throttleTimeout = null
        addEventListener('resize', () =>
        {
            this.measure()
            this.events.trigger('change')

            if(throttleTimeout)
            {
                clearTimeout(throttleTimeout)
            }

            throttleTimeout = setTimeout(() =>
            {
                throttleTimeout = null
                this.events.trigger('throttleChange')
            }, throttleDuration)
        })
    }
}
