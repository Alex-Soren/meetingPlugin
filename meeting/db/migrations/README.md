# 数据库迁移说明

## 规则

- 每个迁移一个文件，文件名 `NNNN_<snake_case>.py`，`revision` 与文件名前缀一致。
- `upgrade()` 写正向 DDL，`downgrade()` 必须可逆；删除列/表前确认无回滚需求。
- 新增列必须给出 `server_default` 或可空，避免存量数据破坏迁移。
- 迁移只改结构，不在迁移里写业务数据回填；需要回填时单独写运维脚本。
- 时间列统一使用 `DateTime(timezone=True)`。
- 模型变更后同时更新 `meeting/db/models/` 与迁移，并跑 `alembic upgrade head`。

## 表

| 表 | 用途 | 备注 |
|---|---|---|
| `meeting` | 会议生命周期、预约、创建者、承载 SFU | 媒体状态在 LiveKit，不在本表 |
| `sfu_node` | SFU 节点静态配置 | 动态负载在 Redis/registry |
| `summary` | 结构化纪要历史 | Redis 只做短期缓存 |
| `user` | 控制台账号与 JWT 角色 | 会议参与者不落表 |

## 命令

```bash
# 升级
poetry run alembic -c meeting/db/alembic.ini upgrade head

# 回滚一步
poetry run alembic -c meeting/db/alembic.ini downgrade -1

# 查看当前版本
poetry run alembic -c meeting/db/alembic.ini current

# 生成迁移（先改模型）
poetry run alembic -c meeting/db/alembic.ini revision --autogenerate -m "describe change"
```
