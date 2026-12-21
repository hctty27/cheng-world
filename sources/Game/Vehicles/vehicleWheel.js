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

// Rear wheels keep their base pose. Steering must not re-mirror a
// front wheel whose geometry was already authored for that side.
export function vehicleWheelYaw(mirrored, index, steering)
{
    return (mirrored ? Math.PI : 0) + (index < 2 ? steering : 0)
}
