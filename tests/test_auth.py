from __future__ import annotations

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.core.errors import UnauthorizedError
from meeting.services.auth import authenticate, upsert_user


async def test_authenticate(session: AsyncSession) -> None:
    await upsert_user(session, "alice", "pw", role="host")
    user = await authenticate(session, "alice", "pw")
    assert user.role == "host"

    with pytest.raises(UnauthorizedError):
        await authenticate(session, "alice", "bad")

    with pytest.raises(UnauthorizedError):
        await authenticate(session, "nobody", "pw")
