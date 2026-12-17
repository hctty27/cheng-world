import { BoxGeometry, Color, CylinderGeometry, Float32BufferAttribute, Mesh, Vector3 } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { islandHeight,westX,westZ } from './ridge.js'

// Mill house and sails share the roadway material, with a separate pivot for the rotor.
export function addMill(game,material) {
    const x = westX(-169), z = westZ(-21), y = islandHeight(x,z)
    const plaster = 0xffe7b0, red = 0xe04d32, wood = 0x703732, glass = 0x3c5568
    const parts = []
    function add(geometry,tint) {
        const colors = new Float32Array(geometry.attributes.position.count*3)
        const c = new Color(tint)
        for(let i=0; i<colors.length; i+=3) c.toArray(colors,i)
        geometry.setAttribute('ridgeTint',new Float32BufferAttribute(colors,3))
        parts.push(geometry)
    }
    function batch(name) {
        const mesh = new Mesh(mergeGeometries(parts.splice(0)),material)
        mesh.name = name
        mesh.castShadow = mesh.receiveShadow = true
        return mesh
    }
    add(new CylinderGeometry(1.1,1.65,4.6,12).translate(0,2,0),plaster)
    add(new CylinderGeometry(1.66,1.72,.5,12).translate(0,.12,0),wood)
    add(new CylinderGeometry(1.46,1.46,.2,12).translate(0,4.3,0),wood)
    add(new CylinderGeometry(.14,1.5,1.34,12).translate(0,5.06,0),red)
    add(new BoxGeometry(.78,1.58,.19).translate(0,.8,1.55),wood)
    add(new BoxGeometry(.45,.52,.16).translate(0,1.09,1.68),glass)
    for(const sign of [-1,1]) {
        add(new BoxGeometry(.14,.78,.62).translate(sign*1.34,2.15,0),glass)
        add(new BoxGeometry(.34,.1,.82).translate(sign*1.37,1.73,0),red)
    }
    // A timber window box below each sill. Keep the rotor sweep clear.
    for(const sign of [-1,1]) {
        add(new BoxGeometry(.4,.23,1.1).translate(sign*1.5,1.57,0),wood)
        for(let i=-2;i<=2;i++){
            add(new CylinderGeometry(.105,.14,.23,5).translate(sign*1.53,1.76,.21*i),0x527e34)
            add(new CylinderGeometry(.12,.085,.14,6).translate(sign*1.54,1.91,.21*i),i%2?0xffb435:0xfff6ca)
        }
    }
    const house = batch('Wind Ridge mill')
    house.position.set(x,y,z)
    house.rotation.y = .55
    game.scene.add(house)
    for(let i=0; i<4; i++) {
        const angle = Math.PI/2*i
        add(new BoxGeometry(.11,2.85,.14).translate(0,1.4,0).rotateZ(angle),wood)
        add(new BoxGeometry(.48,1.93,.08).translate(.27,1.75,0).rotateZ(angle),plaster)
        add(new BoxGeometry(.49,.35,.09).translate(.27,2.58,0).rotateZ(angle),red)
    }
    add(new CylinderGeometry(.22,.28,.52,10).rotateX(Math.PI/2),red)
    const rotor = batch('Wind Ridge sails')
    rotor.position.set(0,3.91,1.65)
    house.add(rotor)
    game.ticker.events.on('tick', () => { rotor.rotation.z -= .32*game.ticker.deltaScaled })
    game.physics.getPhysical({type:'fixed',position:new Vector3(x,y+2,z),
        colliders:[{shape:'cylinder',parameters:[2.4,1.6]}]})
}
