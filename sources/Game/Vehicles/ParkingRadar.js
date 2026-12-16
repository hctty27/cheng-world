// The car mesh and camera use 0.653 world units per metre.
export const metre = 0.653

export function warningBand(distance)
{
    if(distance < 0.5) return 3
    if(distance < 1) return 2
    if(distance <= 2) return 1
    return 0
}

// Eight sectors clockwise from the nose. Sample across each face, plus the corners.
// Measure clearance from the bumper, not from the centre of the chassis.
export function clearances(game, forward, right)
{
    const { physicalVehicle: car, vehicles, RAPIER } = game
    const [length, , width, offset] = vehicles.current.fit.colliders[2]
    const distances = Array(8).fill(Infinity)
    const origin = car.renderPose.position
    const ray = new RAPIER.Ray({ x: 0, y: origin.y - 0.56, z: 0 }, { x: 0, y: 0, z: 0 })
    function probe(sector, along, lateral, dx, dz)
    {
        ray.origin.x = origin.x + forward.x * (along + offset) + right.x * lateral
        ray.origin.z = origin.z + forward.z * (along + offset) + right.z * lateral
        ray.dir.x = forward.x * dx + right.x * dz
        ray.dir.z = forward.z * dx + right.z * dz
        const hit = game.physics.world.castRay(ray, 2 * metre, true,
            RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, car.chassis.physical.body)
        if(hit) distances[sector] = Math.min(distances[sector], hit.timeOfImpact / metre)
    }
    for(const sign of [-1, 1])
    {
        for(let i = -2; i <= 2; i++)
            probe(sign > 0 ? 0 : 4, sign * length, width * i / 2, sign, 0)
        for(let i = -4; i <= 4; i++)
            probe(sign > 0 ? 2 : 6, length * i / 4, sign * width, 0, sign)
        for(const side of [-1, 1])
            probe(((sign > 0 ? 0 : 4) + sign * side + 8) % 8, length * sign, width * side,
                sign * Math.SQRT1_2, side * Math.SQRT1_2)
    }
    return distances
}
