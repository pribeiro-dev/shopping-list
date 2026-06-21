from __future__ import annotations

from fastapi import HTTPException


def api_error(status_code: int, code: str, message: str) -> HTTPException:
    """An HTTPException whose detail carries a stable machine-readable `code`
    plus an English fallback `message`. Clients localise by `code`; anything
    that doesn't recognise it still has a readable message.
    """
    return HTTPException(
        status_code=status_code,
        detail={"code": code, "message": message},
    )
