# 阶段 6 验收：三端与运维

## 目标

移动 H5 与桌面壳可用；部署具备多机弹性与可观测性。

## 验收判据

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| P6-01 | 移动 H5 | 手机浏览器入会 | 布局可用、触摸正常、媒体权限正常 |
| P6-02 | 桌面壳 | Tauri 构建并运行 | 可入会；麦克风/摄像头/屏幕权限正常 |
| P6-03 | 生产 compose | 起完整栈 | nginx 反代 /mcs-api 与 /rtc 正常 |
| P6-04 | K8s | `kubectl apply -f deploy/k8s/` | Pod 就绪；SFU headless DNS 可发现；Ingress `/rtc` 可升级 |
| P6-05 | 弹性 | HPA 扩容、drain 缩容 | 扩容生效；缩容不中断会议 |
| P6-06 | 可观测 | Prometheus 抓取 MCS/SFU | 关键指标可见；告警规则可用 |
| P6-07 | 压测 | 目标并发会议 | 延迟/错误率在阈值内 |
| P6-08 | 文档 | 部署指南 | 从零按文档可复现部署 |

## 未覆盖需人工

- 真机移动网络切换（WiFi/4G）。
- 桌面壳签名与分发。

## 交付记录

**2026-12-03 · 阶段 6（物料交付，运行验收待环境）**

| 编号 | 结果 | 说明 |
|---|---|---|
| P6-01 | 部分通过 | 会中页/首页补充移动端媒体查询（Dock、宫格、抽屉、顶栏适配）；未在真机浏览器入会验证。 |
| P6-02 | 部分通过 | `web/src-tauri` 提供 Tauri 2 脚手架与权限说明；本机无 Rust 工具链，未执行 `cargo tauri build`，签名分发未做。 |
| P6-03 | 部分通过 | `deploy/local/docker-compose.local.yml` + `nginx.conf` 已具备；当前本机用 native LiveKit 调试，未整套 compose 回归。 |
| P6-04 | 部分通过 | `deploy/k8s/` 提供 namespace/secrets/postgres/redis/livekit/mcs/stt-worker/web/ingress 与 README；未在集群 apply 验证。 |
| P6-05 | 部分通过 | SFU drain API 与调度排除已实现；未提供 HPA/PDB，缩容演练未做。 |
| P6-06 | 部分通过 | `deploy/<prometheus>.yml` 用 headless DNS 抓官方 LiveKit `:6789/metrics`；MCS 自身 `/metrics` 未实现，告警规则未提供。 |
| P6-07 | NOT RUN | 未做目标并发压测。 |
| P6-08 | 部分通过 | README / K8s README / 原生 LiveKit 脚本可复现单机调试；从零生产部署待演练。 |

**结论**：三端与运维物料已齐套（移动样式、Tauri 壳、K8s、Prometheus、STT 镜像），本机验证范围为构建与单机运行；真机、集群、压测需后续环境验收。
