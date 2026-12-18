# [程的世界 · Cheng’s World](https://hcsi.cc/)

![CHENG WORLD](./static/social/cheng-world.jpg)

这是程的 3D 个人网站。默认使用简体中文，可在设置中切换繁体中文和英文。个人简介、公开链接和展区主题集中在 [profile.js](./sources/data/profile.js)。

本站基于 [Bruno Simon 的 Folio 2025](https://github.com/brunosimon/folio-2025) 改编，保留 [MIT 许可](./license.md)。项目区和实验室目前展示原作者的作品。

## Setup

Create `.env` file based on `.env.example`

Download and install [Node.js](https://nodejs.org/en/download/) then run this followed commands:

``` bash
# Install dependencies
npm install --force

# Start the development server
npm run dev

# Build for production in the dist/ directory
npm run build
```

## Game loop

#### 0

- Time
- Inputs

#### 1

- Player:pre-physics (Inputs)

#### 2

- PhysicalVehicle:pre-physics (Player:pre-physics)

#### 3

- Physics

#### 4

- PhysicsWireframe (Physics)
- Objects (Physics)

#### 5

- PhysicalVehicle:post-physics (Player:pre-physics)

#### 6

- Player:post-physics (Physics, PhysicalVehicle:post-physics)

#### 7

- View (Inputs, Player:post-physics)

#### 8

- Intro
- DayCycles
- YearCycles
- Weather (DayCycles, YearCycles)
- Zones (Player:post-physics)
- VisualVehicle (PhysicalVehicle:post-physics, Inputs, Player:post-physics, View)

#### 9

- Wind (Weather)
- Lighting (DayCycles, View)
- Tornado (DayCycles, PhysicalVehicle)
- InteractivePoints (Player:post-physics)
- Tracks (VisualVehicle)

#### 10

- Area++ (View, PhysicalVehicle:post-physics, Player:post-physics, Wind)
- Foliage (VisualVehicle, View)
- Fog (View)
- Reveal (DayCycles)
- Terrain (Tracks)
- Trails (PhysicalVehicle)
- Floor (View)
- Grass (View, Wind)
- Leaves (View, PhysicalVehicle)
- Lightnings (View, Weather)
- RainLines (View, Weather, Reveal)
- Snow (View, Weather, Reveal, Tracks)
- VisualTornado (Tornado)
- WaterSurface (Weather, View)
- Benches (Objects)
- Bricks (Objects)
- ExplosiveCrates (Objects)
- Fences (Objects)
- Lanterns (Objects)
- Whispers (Player)

#### 13

- InstancedGroup (Objects, [SpecificObjects])

#### 14

- Audio (View, Objects)
- Notifications
- Title (PhysicalVehicle:post-physics)

#### 998

- Rendering

#### 999

- Monitoring

## Blender

### Export

- Mute the palette texture node (loaded and set in Three.js `Material` directly)
- Use corresponding export presets
- Don't use compression (will be done later)

### Compress

Run `npm run compress`

Will do the following

#### GLB

- Traverses the `static/` folder looking for glb files (ignoring already compressed files)
- Compresses embeded texture with `etc1s --quality 255` (lossy, GPU friendly)
- Generates new files to preserve originals

#### Texture files

- Traverses the `static/` folder looking for `png|jpg` files (ignoring non-model related folders)
- Compresses with default preset to `--encode etc1s --qlevel 255` (lossy, GPU friendly) or specific preset according to path
- Generates new files to preserve originals

#### UI files

- Traverses the `static/ui.` folder looking for `png|jpg` files
- Compresses to WebP

#### Resources

- https://gltf-transform.dev/cli
- https://github.com/KhronosGroup/KTX-Software?tab=readme-ov-file
- https://github.khronos.org/KTX-Software/ktxtools/toktx.html
## 本地预览 SU7 Ultra

1. 此分支附带压缩后的 GLB：`local-assets/xiaomi-su7-ultra.glb`，无需另行下载。
2. 运行 `VITE_LOCAL_SU7_ULTRA=1 npm run dev -- --host 127.0.0.1`（PowerShell：先运行 `$env:VITE_LOCAL_SU7_ULTRA = "1"`）。
3. 在游戏菜单的设置 → 车库选择小米 SU7 Ultra。SU7 Pro 仍是默认车。Ultra 使用模型自带的仪表台和方向盘，按 C 切换到左侧驾驶位；不会加载 SU7 Pro 座舱，也不增加倒车影像或后视镜画面。

本地模型随此分支分发，但不打包到生产构建。模型不适用仓库代码许可证；详情见 [模型许可与署名](local-assets/SU7-ULTRA-CREDITS.md)。来源：[2025 Xiaomi SU7 Ultra](https://sketchfab.com/3d-models/2025-xiaomi-su7-ultra-5fd4113db0a846a4884f575de60b298e)，作者 Ddiaz Design，许可 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)。预览时调整模型比例、朝向和车轮绑定以适配游戏。

Cloudflare Workers Builds 仅在 `feat/su7-ultra` 预览分支启用 Ultra 并随预览打包模型；`main` 和普通生产构建仍不包含 Ultra。
