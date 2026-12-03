# Web 前端设计

## 1. 定位

一套 React 代码交付三端：Web、移动 H5（响应式）、桌面壳（Tauri，阶段 6）。官方 `livekit-client` 不 fork。

## 2. 结构

```
web/src/
├── api/          由 contracts/openapi.yaml 生成的 MCS client（禁止手写平行类型）
├── sdk/          业务薄封装：房间/成员 store、字幕去重、设备切换、虚拟背景
├── components/   会议 UI：宫格/顶栏/Dock/成员/聊天/字幕条/纪要面板/设备检测
├── stores/       状态（阶段 2 起）
├── pages/        首页/会中页/设备检测
└── src-tauri/    桌面壳（阶段 6）
```

## 3. 官方能力映射

| 能力 | 官方 API |
|---|---|
| 入会/发布/订阅 | `Room.connect` / `localParticipant.publishTrack` |
| 字幕 | `RoomEvent.TranscriptionReceived` |
| 字幕开关同步 | `RoomMetadataChanged` |
| 聊天/文件 | DataStream `sendText` / `streamFile` |
| 成员状态（举手/主持人） | participant attributes |
| 成员控制（移交/移除等） | 原生 RPC |
| 虚拟背景/降噪 | `@livekit/track-processors` + 采集约束 |
| 设备切换 | `Room.switchActiveDevice` |

## 4. 契约生成

```
meeting/schemas → openapi.json → contracts/openapi.yaml → openapi-typescript → web/src/api/
```

- 前端只从 `web/src/api` 调 MCS。
- 改字段先改 schemas，再重新生成；不手改生成物。

## 5. 三端策略

- Web：`npm run dev`（Vite，8010，代理 /mcs-api、/health 到 18000）。
- 移动 H5：响应式布局（宫格 1/2/4/6/9/12/16 档），阶段 6 补触摸/安全区。
- 桌面：Tauri 壳加载同一构建产物；系统权限（麦克风/摄像头/屏幕）由壳声明。

## 6. 功能清单（阶段映射）

| 阶段 | 功能 |
|---|---|
| 2 | 建房/入会/音视频/屏幕共享/离开 |
| 3 | 成员管理/主持人移交/聊天/举手/改名/全体静音/设备检测/虚拟背景 |
| 5 | 字幕条/纪要面板 |
| 6 | 移动响应式/桌面壳/布局优化 |
