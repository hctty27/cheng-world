export function season(date=new Date(),override) {
    const [year,month]=new Date(date.getTime()+8*3600000).toISOString().slice(0,7).split('-')
    const winter=override==='christmas' || (override!=='plain' && month==='12')
    return {winter,key:'cheng-world.christmas.'+year}
}

export function collection(storage,key,total) {
    let mask=0
    const full=(1<<total)-1
    try {
        const value=Number(storage?.getItem(key))
        if(Number.isInteger(value) && value>=0 && value<=full) mask=value
    } catch { /* Private mode can deny access. */ }
    return {
        has:i=>Boolean(mask & (1<<i)),
        get count(){return mask.toString(2).split('1').length-1},
        get complete(){return mask===full},
        open(i){
            if(!Number.isInteger(i)||i<0||i>=total||this.has(i)) return false
            mask|=1<<i
            try {storage?.setItem(key,String(mask))} catch { /* Keep the session playable. */ }
            return true
        }
    }
}
