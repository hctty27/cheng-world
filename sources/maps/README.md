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
