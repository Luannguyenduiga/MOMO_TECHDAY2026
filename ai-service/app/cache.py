# Cache implementation for the AI service
from collections import OrderedDict
import hashlib
import json
import threading
import time
from typing import Any

from app.config import Settings


# class MemoryTTLCache: for in-memory caching with TTL (time-to-live) and max items limit.
# Mỗi app (create_app) tạo một instance riêng, nên các test không dùng chung cache.
class MemoryTTLCache:
    def __init__(self, settings: Settings) -> None:
        self.enabled: bool = settings.cache_enabled
        self.ttl_seconds: int = settings.cache_ttl_seconds
        self.max_items: int = settings.cache_max_items
        self._store: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self._lock = threading.Lock()
        self.hits: int = 0
        self.misses: int = 0
    # function to generate a stable SHA256 key based on the endpoint and request body
    @staticmethod
    def make_key(endpoint: str, body: Any) -> str:
        """Tạo khoá sha256(endpoint + body) ổn định."""
        if isinstance(body, (bytes, bytearray)):
            raw_body = bytes(body)
        elif isinstance(body, str):
            raw_body = body.encode("utf-8")
        else:
            raw_body = json.dumps(
                body,
                sort_keys=True,
                ensure_ascii=False,
                separators=(",", ":"),
            ).encode("utf-8")

        digest = hashlib.sha256()
        digest.update(endpoint.strip().encode("utf-8"))
        digest.update(b"::")
        digest.update(raw_body)
        return digest.hexdigest()

    def get(self, key: str) -> tuple[bool, Any]:
        if not self.enabled or self.ttl_seconds <= 0:
            return False, None

        now = time.monotonic()
        with self._lock:
            item = self._store.get(key)
            if item is None:
                self.misses += 1
                return False, None

            expires_at, value = item
            if now >= expires_at:
                del self._store[key]
                self.misses += 1
                return False, None

            self._store.move_to_end(key)
            self.hits += 1
            return True, value

    def set(self, key: str, value: Any, ttl_seconds: int | None = None) -> None:
        if not self.enabled:
            return

        ttl = self.ttl_seconds if ttl_seconds is None else ttl_seconds
        if ttl <= 0:
            return

        expires_at = time.monotonic() + ttl
        with self._lock:
            if key in self._store:
                self._store.move_to_end(key)
            self._store[key] = (expires_at, value)

            while len(self._store) > self.max_items:
                self._store.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()
            self.hits = 0
            self.misses = 0

    def stats(self) -> dict[str, Any]:
        with self._lock:
            return {
                "enabled": self.enabled,
                "items": len(self._store),
                "max_items": self.max_items,
                "ttl_seconds": self.ttl_seconds,
                "hits": self.hits,
                "misses": self.misses,
            }
