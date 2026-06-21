from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from dataclasses import dataclass

from .config import get_settings


@dataclass
class _UserState:
    failures: int = 0
    locked_until: float = 0.0


class LoginLimiter:
    """Lightweight, dependency-free login throttle.

    Two layers, both in-memory (per process):
      * Per-IP sliding window — caps failed attempts from one address.
      * Per-username lockout — exponential backoff after repeated failures,
        so a known username can't be hammered even across IPs.

    State is per-process and resets on restart, which is fine for this control:
    a restart doesn't help an attacker mid-attack. Run a single worker (the
    default here) so the counters are authoritative.

    Note on lockout DoS: locking a username can be abused to deny a real user
    login. The cap keeps it bounded (minutes), and the per-IP layer stops the
    cheap single-source version. For a household-sized instance that trade-off
    is acceptable; raise the thresholds if it bites.
    """

    def __init__(
        self,
        *,
        max_ip: int,
        ip_window: int,
        max_user: int,
        lockout_base: int,
        lockout_max: int,
    ) -> None:
        self.max_ip = max_ip
        self.ip_window = ip_window
        self.max_user = max_user
        self.lockout_base = lockout_base
        self.lockout_max = lockout_max
        self._ip: dict[str, deque[float]] = defaultdict(deque)
        self._user: dict[str, _UserState] = defaultdict(_UserState)
        self._lock = threading.Lock()

    def _prune_ip(self, ip: str, now: float) -> None:
        dq = self._ip[ip]
        cutoff = now - self.ip_window
        while dq and dq[0] < cutoff:
            dq.popleft()

    def retry_after(self, ip: str, username: str) -> int:
        """Seconds the caller must wait if currently blocked, else 0."""
        now = time.monotonic()
        with self._lock:
            self._prune_ip(ip, now)
            dq = self._ip[ip]
            if len(dq) >= self.max_ip:
                return max(1, int(dq[0] + self.ip_window - now))
            st = self._user.get(username)
            if st and st.locked_until > now:
                return max(1, int(st.locked_until - now))
        return 0

    def record_failure(self, ip: str, username: str) -> None:
        now = time.monotonic()
        with self._lock:
            self._prune_ip(ip, now)
            self._ip[ip].append(now)
            st = self._user[username]
            st.failures += 1
            if st.failures >= self.max_user:
                extra = st.failures - self.max_user
                backoff = min(self.lockout_base * (2**extra), self.lockout_max)
                st.locked_until = now + backoff

    def record_success(self, ip: str, username: str) -> None:
        with self._lock:
            self._user.pop(username, None)
            # IP window ages out on its own; a good login shouldn't wipe the
            # record of other failed attempts from the same address.


def _build_limiter() -> LoginLimiter:
    s = get_settings()
    return LoginLimiter(
        max_ip=s.login_max_attempts_per_ip,
        ip_window=s.login_ip_window_seconds,
        max_user=s.login_max_attempts_per_user,
        lockout_base=s.login_lockout_seconds,
        lockout_max=s.login_lockout_max_seconds,
    )


login_limiter = _build_limiter()
