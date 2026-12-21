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

## 车库

本站默认驾驶小米 SU7 Ultra，也可在「设置 → 车库」切换到小米 YU7 、Tesla Roadster 、Porsche 911 Carrera 4S 或小米 Vision GT。之前保存的旧车型会回到 Ultra；若默认车型无法载入，页面提供重试入口。按 C 切换驾驶视角。

YU7 使用自己的原车座舱，支持第一人称、方向盘联动、中控实时地图和实时后视镜，不复用 Ultra 座舱。普通 `npm run dev` 和 `npm run build` 均包含五台车，不需要预览环境变量。构建会按编号拼接 YU7 的四个模型分片，不重新压缩或替换模型。

本个人站点以非商业用途展示这两款模型。作者、改动及 CC BY-NC-SA 4.0 许可见 [SU7 Ultra 模型署名](local-assets/SU7-ULTRA-CREDITS.md) 和 [YU7 模型署名](local-assets/YU7-CREDITS.md)；Tesla Roadster 采用 CC BY 4.0，详见 [Roadster 模型署名](local-assets/ROADSTER-CREDITS.md)。Porsche 911 Carrera 4S 模型及衍生预览图采用 CC BY-SA 4.0，详见 [Porsche 911 模型署名](local-assets/PORSCHE-911-CREDITS.md)。小米 Vision GT 采用 CC BY 4.0，详见 [Vision GT 模型署名](local-assets/VISION-GT-CREDITS.md)。模型及贴图不适用仓库代码许可证。
