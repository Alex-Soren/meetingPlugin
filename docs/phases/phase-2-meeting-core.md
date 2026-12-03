# Phase 2 验收：会议核心

## 目标

单 SFU 跑通完整会议链路：建房 → 入会 → 发布/订阅 → 结束；MCS 落库、token 签发、webhook 验签。

## 范围

- MCS：fastRoom/joinRoom/closeRoom/roomInfo、auth token、sfu webhook。
- 前端：建房/入会/音视频/屏幕共享/离开。
- 部署：app profile（mcs/web）可起。

## 验收判据

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| P2-01 | 建房 | 调 fastRoom | 返回 room_num、sfu_ws_url、token；meeting 行 status=1、sfu_id 非空 |
| P2-02 | 入会 | 两个浏览器用 JoinInfo 入会 | 双方互见音视频 |
| P2-03 | 密码/权限 | 错误密码、未允许提前入会 | 4xx 统一响应，不泄露内部信息 |
| P2-04 | 屏幕共享 | 共享/停止 | 画面正确出现与消失 |
| P2-05 | 结束会议 | 主持人 closeRoom | SFU 房间删除、status=2、客户端收到结束 |
| P2-06 | webhook 验签 | 伪造签名 | 401；真实事件正常处理 |
| P2-07 | 主持人掉线 | 主持人关闭页面 | 自动转交或按配置处理，无“无主持人”僵尸房 |
| P2-08 | 恢复 | MCS 重启 | 进行中会议可重新入会 |
| P2-09 | 回归门禁 | ruff/mypy/pytest/web build | 全绿 |

## 回归纪律

- 每个判据需浏览器实测；控制台零未捕获异常。
- 契约变更同步导出 OpenAPI 与生成 TS。

## 未覆盖需人工

- 弱网/丢包下的体验。
- 多浏览器（Safari/Firefox）兼容。

## 交付记录

**日期**：2026-12-03
**环境**：Docker Desktop（postgres 55432 / redis 56379 / livekit 7880-7882）；MCS 18000。

| 编号 | 结果 | 证据 |
|---|---|---|
| P2-01 | PASS | fastRoom 建房（060212 / 686448）；meeting 行 `sfu_id=sfu1`、`status=1`；LiveKit `room_started` webhook 到达 |
| P2-02 | MANUAL | 双浏览器音视频待人工（本机摄像头/麦克风） |
| P2-03 | PASS | 密码守卫单测通过；非主持人 `closeRoom` 返回 403 |
| P2-04 | MANUAL | 屏幕共享待浏览器人工验证 |
| P2-05 | PASS | 主持人 `closeRoom` → `closed=true`；DB `status=2`；LiveKit 房间删除 |
| P2-06 | PASS | 伪造签名 401（pytest）；真实 webhook（room_started）200 OK（LiveKit 日志 + MCS 访问日志） |
| P2-07 | PARTIAL | 主持人离开转交已实现（`UpdateParticipant.attributes isHost` + DB `creator_id`），浏览器时序待人工 |
| P2-08 | PARTIAL | DB 持久化支持 MCS 重启后 `joinRoom` 重新入会；未单独演练重启 |
| P2-09 | PASS | ruff/mypy 零错误；pytest 18/18；web `tsc + vite build` 通过 |

**结论**：后端链路通过；浏览器音视频/屏幕共享/主持人转交时序待人工验收。
