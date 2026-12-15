import { ExtrudeGeometry, Shape, Vector2 } from 'three/webgpu'

// Block outlines in a 10 x 12 grid. Each letter keeps its own rigid body.
const outlines = {
    C: '10,0 2,0 0,2 0,10 2,12 10,12 10,9 3,9 3,3 10,3',
    H: '0,0 0,12 3,12 3,7.5 7,7.5 7,12 10,12 10,0 7,0 7,4.5 3,4.5 3,0',
    E: '0,0 0,12 10,12 10,9.5 3,9.5 3,7.25 9,7.25 9,4.75 3,4.75 3,2.5 10,2.5 10,0',
    N: '0,0 0,12 3,12 7,5 7,12 10,12 10,0 7,0 3,7 3,0',
    G: '10,12 2,12 0,10 0,2 2,0 10,0 10,7 5,7 5,4.5 7,4.5 7,2.5 3,2.5 3,9.5 10,9.5',
    W: '0,12 2.6,12 3.4,5 5,9 6.6,5 7.4,12 10,12 8.5,0 6,0 5,3.5 4,0 1.5,0',
    O: '2,0 0,2 0,10 2,12 8,12 10,10 10,2 8,0 / 3,3 7,3 7,9 3,9',
    R: '0,0 0,12 8,12 10,10 10,6 8,4.5 10,0 6.8,0 4.8,4.5 3,4.5 3,0 / 3,7 7,7 7,9.5 3,9.5',
    L: '0,12 3,12 3,3 10,3 10,0 0,0',
    D: '0,0 0,12 7,12 10,9 10,3 7,0 / 3,3 6,3 7,4 7,8 6,9 3,9'
}

export function buildLandingSign(model)
{
    const letters = model.children.filter(child => child.name.startsWith('refLetters'))
        .sort((a, b) => a.position.x - b.position.x)
    const word = 'CHENGWORLD'
    if(letters.length !== word.length)
        throw new Error('The landing sign needs ten physical letters')

    // Shift slightly toward the path to keep the last letter clear of the grass.
    const center = letters[0].position.clone().lerp(letters.at(-1).position, 0.46)
    const axis = letters.at(-1).position.clone().sub(letters[0].position).normalize()
    letters.forEach((mesh, i) =>
    {
        const [ shape, ...holes ] = outlines[word[i]].split(' / ').map(path =>
            new Shape(path.split(' ').map(point => new Vector2(...point.split(',').map(Number))))
        )
        shape.holes = holes
        const geometry = new ExtrudeGeometry(shape, {
            depth: 3.5, bevelSegments: 1, bevelThickness: 0.18, bevelSize: 0.18
        })
        geometry.center()
        geometry.scale(0.116, 0.117, 0.119)

        // Use the original palette swatch, including the compressed model's UVs.
        const source = mesh.geometry.attributes.uv
        const target = geometry.attributes.uv
        for(let j = 0; j < target.count; j++)
            target.setXY(j, source.getX(0), source.getY(0))
        mesh.geometry = geometry
        mesh.position.copy(center).addScaledVector(axis, (i - 4.5) * 1.32 + (i < 5 ? -0.26 : 0.26))
        const collider = mesh.children.find(child => child.name.startsWith('cuboid'))
        collider.position.set(0, 0, 0)
        collider.scale.set(1.2, 1.45, 0.46)
    })
}
