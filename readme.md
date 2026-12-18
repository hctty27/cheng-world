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
## SU7 Ultra

本站只保留小米 SU7 Ultra；旧车辆存档会直接启动 Ultra。车库可查看车型，按 C 切换驾驶视角。车辆文件无法载入时，页面提供重试入口。

本地开发：运行 `npm run dev`。验证和构建：运行 `npm run build`，构建产物包含 Ultra 模型和署名。

本个人站点以非商业用途展示此模型。模型作者和许可见 [SU7 Ultra 模型署名与许可](local-assets/SU7-ULTRA-CREDITS.md)，模型不适用仓库代码许可证。

## 小米 YU7 · 分支预览

正式站仍默认 SU7 Ultra。YU7 在 `feat/yu7` 的 Cloudflare 预览启用，本地运行 `VITE_LOCAL_YU7=1 npm run dev` 也可在设置 → 车库试车（PowerShell 先执行 `$env:VITE_LOCAL_YU7 = "1"`）。YU7 使用原模型的座舱和独立驾驶视角，支持第一人称与方向盘联动，不复用 Ultra 的座舱、车机或后视镜画面。

YU7 模型署名与非商业 CC BY-NC-SA 4.0 许可见 [YU7-CREDITS.md](local-assets/YU7-CREDITS.md)；普通正式构建不含 YU7 模型。

## 布加迪 Tourbillon · 分支预览

同一 `feat/yu7` 预览还可选布加迪 Tourbillon。本地可单独用 `VITE_LOCAL_TOURBILLON=1 npm run dev`，或同时开启 YU7 和 Tourbillon。Tourbillon 可驾驶，带原车座舱第一人称、活动方向盘外圈和大地图标记；仪表盘保留原模型显示，不复用 Ultra 的车机或后视镜画面。模型作者、非商业 CC BY-NC-SA 4.0 许可及改动见 [TOURBILLON-CREDITS.md](local-assets/TOURBILLON-CREDITS.md)。正式构建不包含此模型。
