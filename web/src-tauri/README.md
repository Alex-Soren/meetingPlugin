# Tauri 桌面壳

一套 React 构建产物（`web/dist`）由 Tauri 加载，三端复用同一份 UI。

## 开发

```bash
cd web
npm install
npm run dev            # 终端 1：Vite 8010
npm install -D @tauri-apps/cli@^2
npx tauri dev          # 终端 2：桌面窗口加载 http://localhost:8010
```

## 打包

```bash
cd web
npm run build
npx tauri build        # 安装包输出到 src-tauri/target/release/bundle/
```

## 权限说明

- WebRTC 采集依赖 WebView2 的媒体权限；Windows 首次使用会请求麦克风/摄像头。
- 屏幕共享在 Tauri WebView 中的能力随平台/版本不同，若不支持请继续使用浏览器 Web 端。
- `bundle.icon` 为空，正式打包前补 `icons/`（可用 `npx tauri icon path/to/icon.png` 生成）。
