import {half,limit} from '../islands.js'
import {Howler} from 'howler'
import {Group, Mesh, InstancedMesh, Matrix4, SphereGeometry, Float32BufferAttribute} from 'three/webgpu'
import {buildTown} from './town.js'
import {collection,season} from './calendar.js'
import {gifts,plaza,snowCover} from './layout.js'

const messages=[
    ['愿你想见的人，刚好也在来见你的路上。','願你想見的人，剛好也在來見你的路上。','May the person you miss be on their way to you.'],
    ['愿每次远行，都有一盏灯等你回家。','願每次遠行，都有一盞燈等你回家。','May a light always welcome you home.'],
    ['愿你的下一次出发，遇上好天气。','願你的下一次出發，遇上好天氣。','May clear skies greet your next adventure.'],
    ['愿你有时间慢下来，看完一场雪。','願你有時間慢下來，看完一場雪。','May you find time to watch the snow fall.'],
    ['愿你今年悄悄许下的愿望，明年有回音。','願你今年悄悄許下的願望，明年有回音。','May the wish you made in secret come true.'],
    ['愿你有翻山的勇气，也有停下来的自由。','願你有翻山的勇氣，也有停下來的自由。','May you have the courage to climb and the freedom to pause.'],
    ['愿这个冬天，有人陪你走一段很长的路。','願這個冬天，有人陪你走一段很長的路。','May someone walk beside you this winter.']
]
function bells(game,finale) {
    const ctx=Howler.ctx
    if(!ctx || ctx.state!=='running' || game.audio.mute.active) return
    const notes=finale?[523,659,784,988,880,784,659,784,1047]:[659,988,1319]
    notes.forEach((pitch,i)=>{
        const oscillator=ctx.createOscillator(),gain=ctx.createGain(), t=ctx.currentTime+i*(finale ? .23 : .12)
        oscillator.frequency.value=pitch
        gain.gain.setValueAtTime(.0001,t)
        gain.gain.exponentialRampToValueAtTime(.058,t+.014)
        gain.gain.exponentialRampToValueAtTime(.0001,t+1.2)
        oscillator.connect(gain).connect(Howler.masterGain)
        oscillator.start(t)
        oscillator.stop(t+1.25)
    })
}

function celebrations(game,group,town,material,glow,calendar) {
    let storage
    try {storage=window.localStorage} catch { /* Session only */ }
    const found=collection(storage,calendar.key,gifts.length)
    const lights=new Mesh(town.ornaments,glow)
    group.add(lights)
    const packages=town.presents.map((geometry,i)=>{
        const mesh=new Mesh(geometry,material)
        const [x,z]=gifts[i]
        mesh.position.set(x,.72,z)
        mesh.visible=!found.has(i)
        group.add(mesh)
        return mesh
    })
    const snowCount=game.quality.level===0?360:150
    const flake=new SphereGeometry(.052,4,3)
    const colors=new Float32Array(flake.attributes.position.count*3).fill(1)
    flake.setAttribute('ridgeTint',new Float32BufferAttribute(colors,3))
    const snow=new InstancedMesh(flake,glow,snowCount)
    snow.frustumCulled=false
    const sparks=new InstancedMesh(flake,glow,120)
    sparks.frustumCulled=false
    group.add(snow,sparks)
    const matrix=new Matrix4()
    const hud=document.createElement('div')
    hud.style.cssText='position:fixed;top:max(15px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:8;pointer-events:none;text-align:center;font:600 14px/1.55 system-ui;color:#fff4ce;background:#163a36ed;border:1px solid #e1ba72;border-radius:16px;padding:9px 17px;max-width:min(65vw,420px);width:max-content;white-space:pre-line;box-shadow:0 6px 25px #24142c35'
    hud.hidden=true
    hud.setAttribute('role','status')
    document.body.append(hud)
    let time=0, until=0, message='', launch=-50,lit=found.complete, nearTree=false,nearMail=false
    const lang=()=>({'zh-CN':0,'zh-TW':1,en:2})[game.i18n.language]??0
    const tr=(...values)=>values[lang()]
    function greet(text,seconds=5){message=text;until=time+seconds}
    function finale(wish){
        launch=time
        lit=true
        bells(game,true)
        greet((wish?wish+'\n':'')+tr('七份礼物，七个心愿\n愿你每一次转弯，都遇见意料之外的好风景。','七份禮物，七個心願\n願你每一次轉彎，都遇見意料之外的好風景。','Seven gifts, seven wishes\nMay every turn bring an unexpected view.')+'\nMerry Christmas  ·  何程',9)
    }
    game.inputs.events.on('honk',action=>{
        if(!action.active||!nearTree||!group.visible)return
        if(found.complete) finale()
        else {lit=!lit;bells(game,false)}
    })
    return (pos,dt)=>{
        time+=dt
        const {x,z}=pos
        const active=game.respawns.canVisit('town') && x>99 && x<limit && Math.abs(z)<half
        hud.hidden=!active || !!game.modals.current || !document.documentElement.classList.contains('is-started')
        snow.visible=active
        sparks.visible=active && time-launch<6
        if(!active){nearTree=false;nearMail=false;return}
        const tree=Math.hypot(x-plaza.x,z-plaza.z)<12
        if(tree && !nearTree) {
            lit=true
            if(found.complete) finale()
            else {bells(game,false);greet(tr('圣诞树亮了！鸣笛可以切换树灯。','聖誕樹亮了！鳴笛可以切換樹燈。','The tree is lit! Honk to toggle its lights.'))}
        }
        nearTree=tree
        const mail=Math.hypot(x-131,z-41)<5
        if(mail&&!nearMail) greet(tr('来自何程的信\n谢谢你把车开到这座小岛。愿你在忙碌的日子里，也总有时间去看喜欢的风景。','來自何程的信\n謝謝你把車開到這座小島。願你在忙碌的日子裡，也總有時間去看喜歡的風景。','A letter from Cheng\nThanks for visiting my island. May you always find time for the places you love.'),9)
        nearMail=mail
        lights.material=lit?glow:material
        packages.forEach((mesh,i)=>{
            if(!mesh.visible)return
            mesh.position.y=.86+.12*Math.sin(time*2+i)
            mesh.rotation.y=.32*time+i
            if(Math.hypot(x-mesh.position.x,z-mesh.position.z)<2.9 && pos.y<5 && found.open(i)) {
                mesh.visible=false
                if(found.complete) finale(messages[i][lang()])
                else {bells(game,false); greet(messages[i][lang()])}
            }
        })
        const heading=tr('圣诞小镇','聖誕小鎮','Christmas Village')+'   ✦   '+found.count+' / 7'
        let closest=Infinity
        gifts.forEach(([gx,gz],i)=>{
            if(!found.has(i)) closest=Math.min(closest,Math.hypot(gx-x,gz-z))
        })
        const hint=found.complete?tr('回广场鸣笛，再看一次烟花','回廣場鳴笛，再看一次煙火','Honk at the tree for fireworks'):tr('靠近礼物，收集祝福','靠近禮物，收集祝福','Drive up to a gift to open it')+' · '+Math.ceil(closest)+' m'
        const content=heading+'\n'+(time<until?message:hint)
        if(hud.textContent!==content) hud.textContent=content
        snow.count=Math.floor(snowCount*Math.min(1,(x-99)/24)*(.45+.55*snowCover(x,z)))
        for(let i=0;i<snow.count;i++){
            const wrap=(n,size)=>n-size*Math.floor(n/size)
            const sx=x+wrap(i*17.83-x+time*.63,42)-21,sz=z+wrap(i*31.72-z+Math.sin(i+time),42)-21
            snow.setMatrixAt(i,matrix.makeTranslation(sx,wrap(i*7.37-time*(1.5+i%6*.19),20),sz))
        }
        snow.instanceMatrix.needsUpdate=true
        if(sparks.visible) {
            for(let i=0;i<120;i++){
                const t=(time-launch+Math.floor(i/40)*.66)%2,a=i*2.4,r=t*4.5
                sparks.setMatrixAt(i,matrix.makeScale(2,2,2).setPosition(x+r*Math.cos(a),7+t*(7+i%6)-5*t*t,z+r*Math.sin(a)))
            }
            sparks.instanceMatrix.needsUpdate=true
        }
    }
}

// Build once when the player approaches the coast. Teleporting also enters this gate.
export function mountFestival(game,material,glow) {
    const calendar=season(new Date(),import.meta.env.DEV ? import.meta.env.VITE_FESTIVAL : undefined)
    const group=new Group()
    group.name='East Island'
    game.scene.add(group)
    let update,ready=false
    function tick() {
        const pos=game.physicalVehicle.position
        group.visible=pos.x>0
        if(!group.visible && !ready)return
        if(!ready) {
            const town=buildTown(calendar.winter)
            for(const key of ['land','houses','lights']){
                const mesh=new Mesh(town[key],key==='lights'?glow:material)
                mesh.castShadow=key==='houses'
                mesh.receiveShadow=true
                group.add(mesh)
            }
            game.physics.getPhysical({type:'fixed',friction:.2,colliders:town.colliders})
            if(calendar.winter)update=celebrations(game,group,town,material,glow,calendar)
            ready=true
        }
        update?.(pos,game.ticker.delta)
    }
    tick()
    game.ticker.events.on('tick',tick)
    return calendar.winter
}
