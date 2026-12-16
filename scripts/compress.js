import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises'
import { glob } from 'glob'
import sharp from 'sharp'
import { checkAsset } from './asset-format.js'

const root = path.resolve(process.argv[2] || 'static')
const out = process.argv.indexOf('--out')
if (out !== -1 && !process.argv[out + 1]) throw new Error('Missing output directory')
const destination = out === -1 ? root : path.resolve(process.argv[out + 1])
const cli = fileURLToPath(new URL('../node_modules/@gltf-transform/cli/bin/cli.js', import.meta.url))

function run(command, ...args) {
    const result = spawnSync(command, args, { stdio: 'inherit' })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(command + ' failed: ' + (result.signal || result.status))
}

async function model(input, output, dir) {
    await checkAsset(input)
    const data = await readFile(input)
    const json = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)))
    let source = input
    if (json.images?.length) {
        source = path.join(dir, 'textures.glb')
        run(process.execPath, cli, 'etc1s', input, source, '--quality', '255')
        await checkAsset(source)
    }
    if (!json.meshes?.length) return copyFile(source, output)
    run(process.execPath, cli, 'draco', source, output, '--method', 'edgebreaker',
        '--quantization-volume', 'mesh', '--quantize-position', '12', '--quantize-normal', '6',
        '--quantize-texcoord', '6', '--quantize-color', '2', '--quantize-generic', '2')
}

function texturePreset(file) {
    const defaultPreset = '--nowarn --2d --t2 --encode etc1s --qlevel 255 --assign_oetf srgb --target_type RGB'
    const presets = [
        [ /test.png$/,                            '--nowarn --2d --t2 --encode etc1s --qlevel 255 --assign_oetf linear --target_type R --swizzle r001' ],

        [ /whispers\/whisperFlame.png$/,          '--nowarn --2d --t2 --encode uastc --qlevel 255 --assign_oetf linear --target_type R --swizzle r001' ],
        [ /achievements\/glyphs.png$/,            '--nowarn --2d --t2 --encode etc1s --qlevel 255 --assign_oetf linear --target_type R --swizzle r001' ],
        [ /areas\/satanStar.png$/,                '--nowarn --2d --t2 --encode etc1s --qlevel 255 --assign_oetf linear --target_type R --swizzle r001' ],
        [ /floor\/slabs.png$/,                    '--nowarn --2d --t2 --encode etc1s --qlevel 255 --assign_oetf linear --target_type R --swizzle r001' ],
        [ /foliage\/foliageSDF.png$/,             '--nowarn --2d --t2 --encode etc1s --qlevel 255 --assign_oetf linear --target_type R --swizzle r001' ],
        [ /interactivePoints\/.+.png$/,           '--nowarn --2d --t2 --encode etc1s --qlevel 255 --assign_oetf linear --target_type R --swizzle r001' ],
        [ /intro\/.+.png$/,                       '--nowarn --2d --t2 --encode etc1s --qlevel 255 --assign_oetf linear --target_type R --swizzle r001' ],
        [ /jukebox\/jukeboxMusicNotes.png$/,      '--nowarn --2d --t2 --encode etc1s --qlevel 255 --assign_oetf linear --target_type R --swizzle r001' ],
        [ /overlay\/overlayPattern.png$/,         '--nowarn --2d --t2 --encode uastc --assign_oetf linear' ],
        [ /palette.png$/,                         '--nowarn --2d --t2 --encode uastc --genmipmap --assign_oetf srgb --target_type RGB' ],
        [ /terrain\/terrain.png$/,                '--nowarn --2d --t2 --encode uastc --genmipmap --assign_oetf linear --target_type RGB' ],
        [ /career\/.+png$/,                       '--nowarn --2d --t2 --encode uastc --assign_oetf srgb --target_type RG' ],
        [ /whispers\/whisperFlame.png$/,          '--nowarn --2d --t2 --encode etc1s --qlevel 255 --assign_oetf linear --target_type R' ],
    ]
    return (presets.find(([pattern]) => pattern.test(file))?.[1] ?? defaultPreset).split(' ')
}

const files = await glob('**/*.{glb,png,jpg}', {
    cwd: root, nodir: true, ignore: ['**/*-{draco,ktx,compressed}.glb', '**/{favicons,social}/**']
})
if (!files.length) throw new Error('No assets in ' + root)
const outputs = new Set()
const jobs = files.sort().map(file => {
    const input = path.join(root, file)
    const name = file.split(path.sep).join('/')
    const suffix = name.endsWith('.glb') ? '-compressed.glb' : name.startsWith('ui/') ? '.webp' : '.ktx'
    const target = path.join(destination, file.replace(/\.[^.]+$/, suffix))
    if (outputs.has(target)) throw new Error('Duplicate output ' + target)
    outputs.add(target)
    return { input, target, name }
})

for (const { input, target, name } of jobs) {
    console.log(name, '->', target)
    if (process.argv.includes('--dry-run')) continue
    const parent = path.dirname(target)
    await mkdir(parent, { recursive: true })
    const dir = await mkdtemp(path.join(parent, '.compress-'))
    try {
        const output = path.join(dir, 'result' + path.extname(target))
        if (target.endsWith('.glb')) await model(input, output, dir)
        else if (target.endsWith('.webp')) await sharp(input).webp({ quality: 80 }).toFile(output)
        else {
            run('toktx', ...texturePreset(name), output + '2', input)
            await rename(output + '2', output)
        }
        await checkAsset(output)
        await rename(output, target)
    } finally {
        await rm(dir, { recursive: true, force: true })
    }
}
