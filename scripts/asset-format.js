import { open } from 'node:fs/promises'
import { extname } from 'node:path'

export async function checkAsset(file) {
    const handle = await open(file, 'r')
    try {
        const { size } = await handle.stat()
        const header = Buffer.alloc(20)
        await handle.read(header, 0, 20, 0)
        const valid = {
            '.glb': header.toString('ascii',0,4) === 'glTF' && header.readUInt32LE(4) === 2 &&
                header.readUInt32LE(8) === size && header.toString('ascii',16,20) === 'JSON' &&
                header.readUInt32LE(12) + 20 <= size,
            '.png': header.toString('hex',0,8) === '89504e470d0a1a0a',
            '.ktx': header.toString('hex',0,12) === 'ab4b5458203230bb0d0a1a0a',
            '.webp': header.toString('ascii',0,4) === 'RIFF' && header.toString('ascii',8,12) === 'WEBP'
        }
        if (size < 20 || !valid[extname(file)]) throw new Error('Invalid asset header: ' + file)
        return size
    } finally {
        await handle.close()
    }
}
