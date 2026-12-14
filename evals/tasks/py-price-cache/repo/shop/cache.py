"""A small time-based memoizer for slow lookups."""

import functools
import time


def memoize(ttl=300, clock=time.monotonic):
    def wrap(fn):
        store = {}

        @functools.wraps(fn)
        def inner(*args, **kwargs):
            key = (fn.__qualname__,) + args
            hit = store.get(key)
            now = clock()
            if hit is not None and now - hit[0] < ttl:
                return hit[1]
            value = fn(*args, **kwargs)
            store[key] = (now, value)
            return value

        inner.cache_clear = store.clear
        return inner

    return wrap
