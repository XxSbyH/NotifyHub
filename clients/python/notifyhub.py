"""
NotifyHub 零依赖 Python 客户端（仅使用标准库）
支持 Bearer Token、HMAC-SHA256、单行 DSN 与环境变量初始化，默认静默容错不阻断主业务。
"""

from __future__ import annotations

import functools
import hashlib
import hmac
import json
import os
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable, Dict, List, Optional, TypeVar

F = TypeVar("F", bound=Callable[..., Any])


class NotifyHubClient:
    def __init__(
        self,
        base_url: str,
        *,
        token: Optional[str] = None,
        hmac_secret: Optional[str] = None,
        default_project: Optional[str] = None,
        default_target: Optional[str] = None,
        timeout: float = 5.0,
        raise_on_error: bool = False,
    ) -> None:
        cleaned = base_url.rstrip("/")
        if cleaned.endswith("/v1/notify") or cleaned.endswith("/notify"):
            self.endpoint = cleaned
        else:
            self.endpoint = f"{cleaned}/v1/notify"
        self.token = token
        self.hmac_secret = hmac_secret
        self.default_project = default_project
        self.default_target = default_target
        self.timeout = timeout
        self.raise_on_error = raise_on_error

    @classmethod
    def from_dsn(
        cls,
        dsn: str,
        *,
        timeout: float = 5.0,
        raise_on_error: bool = False,
    ) -> "NotifyHubClient":
        """
        从单行 DSN 初始化：
        https://nh_your_key@notice.example.com/v1/notify?project=my-app&target=default
        """
        parsed = urllib.parse.urlparse(dsn)
        token = urllib.parse.unquote(parsed.username) if parsed.username else None
        host = parsed.hostname or ""
        port = f":{parsed.port}" if parsed.port else ""
        path = parsed.path or "/v1/notify"
        base_url = f"{parsed.scheme}://{host}{port}{path}"
        qs = urllib.parse.parse_qs(parsed.query)
        default_project = qs.get("project", [None])[0]
        default_target = qs.get("target", [None])[0]
        return cls(
            base_url,
            token=token,
            default_project=default_project,
            default_target=default_target,
            timeout=timeout,
            raise_on_error=raise_on_error,
        )

    @classmethod
    def from_env(cls, *, timeout: float = 5.0, raise_on_error: bool = False) -> "NotifyHubClient":
        """从 NOTIFYHUB_DSN 或 NOTIFYHUB_URL + NOTIFYHUB_TOKEN / NOTIFYHUB_HMAC_SECRET 初始化。"""
        dsn = os.getenv("NOTIFYHUB_DSN")
        if dsn:
            return cls.from_dsn(dsn, timeout=timeout, raise_on_error=raise_on_error)
        base_url = os.getenv("NOTIFYHUB_URL", "")
        if not base_url:
            raise ValueError("Missing NOTIFYHUB_DSN or NOTIFYHUB_URL environment variable")
        return cls(
            base_url,
            token=os.getenv("NOTIFYHUB_TOKEN"),
            hmac_secret=os.getenv("NOTIFYHUB_HMAC_SECRET"),
            default_project=os.getenv("NOTIFYHUB_PROJECT"),
            default_target=os.getenv("NOTIFYHUB_TARGET"),
            timeout=timeout,
            raise_on_error=raise_on_error,
        )

    def notify(
        self,
        message: Optional[str] = None,
        *,
        title: Optional[str] = None,
        level: Optional[str] = None,
        project: Optional[str] = None,
        target: Optional[str] = None,
        tags: Optional[List[str]] = None,
        metadata: Optional[Dict[str, Any]] = None,
        silent: Optional[bool] = None,
        dedup_key: Optional[str] = None,
        dedup_ttl: Optional[int] = None,
        link: Optional[Dict[str, str]] = None,
        template: Optional[str] = None,
        vars: Optional[Dict[str, Any]] = None,
    ) -> Optional[Dict[str, Any]]:
        payload: Dict[str, Any] = {}
        if level is not None:
            payload["level"] = level
        elif template is None:
            payload["level"] = "info"
        resolved_project = project or self.default_project
        resolved_target = target or self.default_target

        if resolved_project:
            payload["project"] = resolved_project
        if resolved_target:
            payload["target"] = resolved_target
        if title:
            payload["title"] = title
        if message is not None:
            payload["message"] = message
        if tags:
            payload["tags"] = tags
        if metadata:
            payload["metadata"] = metadata
        if silent is not None:
            payload["silent"] = silent
        if dedup_key:
            payload["dedup_key"] = dedup_key
        if dedup_ttl is not None:
            payload["dedup_ttl"] = dedup_ttl
        if link:
            payload["link"] = link
        if template:
            payload["template"] = template
        if vars:
            payload["vars"] = vars

        raw_body = json.dumps(payload, ensure_ascii=False)
        headers: Dict[str, str] = {"Content-Type": "application/json; charset=UTF-8"}

        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        elif self.hmac_secret:
            ts = str(int(time.time()))
            sig = hmac.new(
                self.hmac_secret.encode("utf-8"),
                f"{ts}.{raw_body}".encode("utf-8"),
                hashlib.sha256,
            ).hexdigest()
            headers["X-Timestamp"] = ts
            headers["X-Signature-256"] = f"sha256={sig}"
        else:
            if self.raise_on_error:
                raise ValueError("Either token or hmac_secret must be configured")
            return None

        req = urllib.request.Request(
            self.endpoint,
            data=raw_body.encode("utf-8"),
            headers=headers,
            method="POST",
        )

        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception:
            if self.raise_on_error:
                raise
            return None

    def debug(self, message: str, **kwargs: Any) -> Optional[Dict[str, Any]]:
        return self.notify(message, level="debug", **kwargs)

    def info(self, message: str, **kwargs: Any) -> Optional[Dict[str, Any]]:
        return self.notify(message, level="info", **kwargs)

    def success(self, message: str, **kwargs: Any) -> Optional[Dict[str, Any]]:
        return self.notify(message, level="success", **kwargs)

    def warning(self, message: str, **kwargs: Any) -> Optional[Dict[str, Any]]:
        return self.notify(message, level="warning", **kwargs)

    def error(self, message: str, **kwargs: Any) -> Optional[Dict[str, Any]]:
        return self.notify(message, level="error", **kwargs)

    def critical(self, message: str, **kwargs: Any) -> Optional[Dict[str, Any]]:
        return self.notify(message, level="critical", **kwargs)

    def notify_on_error(
        self,
        *,
        title: Optional[str] = None,
        level: str = "error",
        project: Optional[str] = None,
        dedup_key: Optional[str] = None,
        reraise: bool = True,
    ) -> Callable[[F], F]:
        """装饰器：函数抛异常时自动发送错误通知。"""

        def decorator(func: F) -> F:
            @functools.wraps(func)
            def wrapper(*args: Any, **kwargs: Any) -> Any:
                try:
                    return func(*args, **kwargs)
                except Exception as exc:
                    tb = traceback.format_exc()[-1500:]
                    self.notify(
                        f"{type(exc).__name__}: {exc}\n\n{tb}",
                        title=title or f"{func.__name__} 执行失败",
                        level=level,
                        project=project,
                        dedup_key=dedup_key or f"err:{func.__name__}:{type(exc).__name__}",
                    )
                    if reraise:
                        raise
                    return None

            return wrapper  # type: ignore[return-value]

        return decorator
