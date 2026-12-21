// Most cars share one wheel model and mirror it for the other side.
// Authored four-wheel models already include the matching side and axle.
export function instantiateVehicleWheel(root, index)
{
    const authored = root.children.find(child => child.name === `wheelVariant${index}`)
    const container = (authored ?? root).clone(true)
    const mirrored = !authored && index % 2 === 0
    if(mirrored) container.rotation.y = Math.PI
    return { container, mirrored }
}
