import { Respawns } from '../../Game/Respawns.js'
import { eastHeight } from './festival/layout.js'
import { islandHeight } from './ridge.js'
import { launch } from './leaps.js'

function region(x){
    return x < -96 ? 'west' : x > 96 ? 'east' : 'main'
}

export class IslandSpawns extends Respawns {
    constructor(markers,name,height,storage){
        super(markers,name,height)
        this.storage=storage
        this.visited=new Set(['main'])
        this.safe='main'
        this.wet=0
        for(const side of ['west','east']){
            try {
                if(storage?.getItem('cheng-world.visited.'+side)==='1')this.visited.add(side)
            } catch { /* Storage can be disabled. */ }
        }
    }

    canVisit(name){
        const point=this.getByName(name)
        return !!point && this.visited.has(region(point.position.x))
    }

    getClosest(position){
        return super.getClosest(position,point=>region(point.position.x)===this.safe)
    }

    // Updated at the physics rate, independent of the display frame rate.
    afterStep(car,player){
        launch(car,player)
        const {x,y,z}=car.position
        // Sea floor is shallow enough to support the wheels. Recover even
        // when the car rests there without crossing the world fall threshold.
        this.wet=y<0 ? this.wet+1 : 0
        if(this.wet>=15 || y < -1.35){
            const point=this.getClosest(car.position) ?? this.getDefault()
            car.moveTo(point.position,point.rotation)
            this.wet=0
            return
        }
        if(car.upward.y<.55 || car.wheels.inContactCount<2 || y<.58 || Math.abs(z)>96)return
        const side=region(x)
        if(side===this.safe)return
        // Ice and the shallow seabed can both support the car. Only count
        // wheels resting on dry ground on the destination side.
        let dry=0
        for(const wheel of car.wheels.items){
            const p=wheel.contactPoint
            if(wheel.inContact && p && p.y>=0 && region(p.x)===side)dry++
        }
        if(dry<2)return
        if(side==='main'){
            if(Math.abs(x)<86 && y>.85)this.safe=side
            return
        }
        if(Math.abs(x)>=192)return
        const h=side==='east'?eastHeight(x,z):islandHeight(x,z)
        if(h<.1 || y<h+.3 || y>h+2.5)return
        this.safe=side
        if(this.visited.has(side))return
        this.visited.add(side)
        try {this.storage?.setItem('cheng-world.visited.'+side,'1')} catch { /* Session only. */ }
        this.onDiscovery?.(side)
    }
}
