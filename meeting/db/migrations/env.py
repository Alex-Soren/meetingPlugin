"""Alembic 环境：从 config.yaml 的 database.url_sync 读取同步连接串。"""

from __future__ import annotations

from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool

import meeting.db.models  # noqa: F401  注册所有模型到 metadata
from meeting.config import load_settings
from meeting.db.base import Base

config = context.config

# 使用 alembic.ini 中的日志配置；没有配置文件时保持默认日志。
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Alembic 使用同步驱动执行 DDL，避免 asyncpg 在迁移场景的连接管理复杂性。
settings = load_settings()
config.set_main_option("sqlalchemy.url", settings.database.url_sync)

# 目标 metadata：必须导入全部模型，autogenerate 才能看到完整表结构。
target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """离线模式：只生成 SQL，不建立数据库连接。"""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """在线模式：建立一次性同步连接并执行迁移。"""
    section = config.get_section(config.config_ini_section, {})
    # NullPool 避免 Alembic 进程退出时残留连接。
    connectable = engine_from_config(section, prefix="sqlalchemy.", poolclass=pool.NullPool)
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
