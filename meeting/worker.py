"""STT worker 入口（双入口②）。

与 MCS 同库、独立进程：`poetry run meeting stt` 或 console script `meeting-worker`。
阶段 1 仅提供可启动占位；engines/agent/jobs/sink/summary 在阶段 5 落地。
"""

from __future__ import annotations

from meeting.stt.jobs import run_worker


def main() -> None:
    run_worker()


if __name__ == "__main__":
    main()
