"""Bounded retries for temporary failures while reading public notice sources."""
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from functools import wraps
from http.client import HTTPException
from time import sleep
from urllib.error import HTTPError


def retry_read(read):
    @wraps(read)
    def wrapped(*args, **kwargs):
        for attempt in range(3):
            try:
                return read(*args, **kwargs)
            except (HTTPException, OSError) as exc:
                if attempt == 2:
                    raise
                delay = 2 ** attempt
                if isinstance(exc, HTTPError):
                    if exc.code not in (408, 429, 500, 502, 503, 504):
                        raise
                    header = exc.headers.get("Retry-After") if exc.headers else None
                    if header:
                        try:
                            seconds = int(header) if header.isdecimal() else (
                                parsedate_to_datetime(header) - datetime.now(timezone.utc)
                            ).total_seconds()
                        except (ValueError, TypeError, OverflowError):
                            raise exc
                        if seconds > 60:
                            raise
                        delay = max(delay, seconds)
                sleep(delay)
    return wrapped
