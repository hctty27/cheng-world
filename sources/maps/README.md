# 地图接入

当前默认地图为 `classic`。在 `sources/maps/index.js` 注册适配器后，可用 `VITE_MAP_ID` 选择启动地图。修改本地环境变量后重启 Vite。每次启动只挂载一张地图，旧世界的订阅与物理对象尚未全部支持卸载。

## 新增地图

1. 在独立目录提供清单和适配器。清单声明唯一 ID、世界范围、默认出生点、昼夜小地图和可见地点。地图面板以世界 X 轴向右、Z 轴向下。地点偏移使用归一化坐标。
2. 通过 `resources(compressed)` 返回 intro 和 world 两组资源。出生点必须在 intro 阶段就绪。共享资源由游戏入口合入，两个批次的资源键都要唯一。
3. 实现 `createRespawns(resources, defaultName)`。保留未在面板列出的出生点，以支持 `VITE_PLAYER_SPAWN`。使用现有 Respawns 时省略高度参数即可沿用模型 Y 坐标。
4. 实现 `createWorld(game)`、`createTerrain(game)`、`mount(world, vehicle)` 和 `reset(world)`。旧世界的 intro、车辆和天气仍依赖现有对象结构。classic 地形只适用于以原点为中心的正方形高度场。矩形投影仅用于地图面板。
5. 运行 `npm run build`，检查地点、传送、停车、重置和两个驾驶视角。

## 驾驶环境

适配器可实现 `createEnvironment(game)`，返回 `MapEnvironment`。没有这个方法时使用无水环境。环境在世界和物理控制器之前创建，依赖碰撞体的查询应延迟到调用时读取。

- `groundHeight(position)` 返回道路高度，供俯视跟随、地形显示范围和轮胎音效使用。多层道路需要结合传入的 Y 坐标判断所在层。
- `wheelSlip(ground, normalSlip)` 根据单个车轮的接触体返回 Rapier 摩擦参数。悬空或普通路面返回默认值。
- `isSubmerged(position)` 控制刚体阻尼。`water` 控制水面显示。`resetBelow` 单独控制物体跌落重置，设置为 null 时不按高度重置。
- 车辆显示对象由游戏创建。相机和换车逻辑读取 `game.visualVehicle`。旧世界保留同一实例的引用，地图无需再次创建车辆。

## 山谷试车场

运行 `npm run dev` 后访问 `/test-track.html`。它是独立的 Vite 入口，使用自己的 MapManager、GameEngine 和 Rapier 世界，无需更改默认首页或设置 VITE_MAP_ID。车辆使用 SU7 的物理配置和简化测试外观。按 WASD 或方向键驾驶，Shift 加速，空格刹车，R 回到当前测试点。手机提供触控按钮。

测试道路采用常驻闭环曲面，顶点与索引同时用于绘制和碰撞。地形以 64 单位为区块，绘制 7×7 区块，近处 3×3 加载碰撞体，速度超过阈值后向行驶方向增加预加载。地形和植被在本地生成，不下载远程区块。路标、桥墩、植被仅作视觉参照。每次只运行一张地图。

运行 `node --test tests/terrain-stream.test.js tests/parking.test.js` 可验证接缝、跨层查询、失败回滚和实际车辆通过上下层道路。

## 性能与资源

- 访问 `/#stats` 或 `/test-track.html#stats`，每半秒查看渲染后端、帧率、像素比、绘制调用、三角形和资源计数。GPU tracked 只统计 Three.js 记录的字节数。判断泄漏时先预热，再沿相同路线往返比较。首页还显示缓存和请求数，试车场显示分块和刚体数。
- 首页桌面高低画质的像素比分别限制到 2 和 1.25，移动设备限制到 1.5 和 1。相同 URL 共享首个请求和配置，要求不同采样设置时应创建独立纹理。缓存随引擎释放，分块独占的资源在卸载时释放。
- Node 24 环境执行 `npm run map:validate`，检查 classic 两套清单、文件头、昼夜地图和试车场传送点。此检查已加入构建。添加新适配器时同步扩展校验脚本。
- 安装 KTX-Software，确保 PATH 中可用 toktx。先运行 `npm run map:optimize -- --dry-run` 查看清单，再用 `npm run map:optimize` 生成到 .map-build 目录。检查画质和体积后按需复制到 static。旧命令 `npm run compress` 仍会更新 static 中的派生文件。每个文件独立写入并检查文件头后再替换，失败时保留该文件的旧版本。

## 南岸栈桥

进入原地图后，从地图面板选择「南岸栈桥」，或沿保龄球场南侧从任意一端上桥。默认出生点仍是 landing。开发时可用 `VITE_PLAYER_SPAWN=pier` 直接在桥上启动。

桥面与碰撞网格共用曲线边缘采样。修改路线后运行 `node --test tests/map-manager.test.js tests/parking.test.js`，检查传送点、SU7 过桥和两端与原地形的接缝。

## 西岛山路

从原赛道西侧中间的海湾上桥，沿山路途经听风岭的风车和樱林湾，再由另一座桥回到原岛。可双向行驶。地图面板提供两个传送点，开发时也可用 `VITE_PLAYER_SPAWN=ridge` 或 `VITE_PLAYER_SPAWN=grove` 测试。

原岛 GLB 高度场仍为 192 × 192。世界地图的范围扩大到 304 × 192，中心移至 (-56, 0)。地图面板和车内导航复用同一张合成底图。修改山路时，调整 ridge.js 的控制点和停车带，渲染、碰撞、植被避让、相机和导航从同一条中心线采样。运行 `node --test tests/ridge.test.js tests/parking.test.js` 检查桥面接缝、地形、传送和双向试驾。
