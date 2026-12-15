"""A small time-based memoizer for slow lookups."""

import functools
import inspect
import time


def memoize(ttl=300, clock=time.monotonic):
    def wrap(fn):
        store = {}
        sig = inspect.signature(fn)

        @functools.wraps(fn)
        def inner(*args, **kwargs):
            # the key is every argument as the function sees it: positional or keyword, defaults filled in
            bound = sig.bind(*args, **kwargs)
            bound.apply_defaults()
            key = (fn.__qualname__, tuple(sorted(bound.arguments.items())))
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
