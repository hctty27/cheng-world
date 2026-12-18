import { su7Ultra } from '../../data/vehicles.js'

// Remap the driver-eye offset (camera axes) to the car's +X-forward axes.
const [ lateral, height, backward ] = su7Ultra.inlineCabin.eye
const eye = [ -backward, height, lateral ]

// Raise the physical display plane just enough to avoid depth conflicts. Use
// rays from the driver seat to move its center and size together; a normal-only
// lift makes the display appear shifted right relative to the baked glass.
export function mountUltraDisplay({ center, width, height, tilt = 0, inset, clearance })
{
    const relative = center.map((value, axis) => value - eye[axis])
    const distance = Math.cos(tilt) * relative[0] + Math.sin(tilt) * relative[1]
    const scale = 1 - clearance / distance
    return {
        center: relative.map((value, axis) => eye[axis] + value * scale),
        width: (width - inset * 2) * scale,
        height: (height - inset * 2) * scale,
        tilt
    }
}
