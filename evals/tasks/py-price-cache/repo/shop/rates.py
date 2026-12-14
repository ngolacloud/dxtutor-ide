"""Exchange rates from the provider (slow, billed per call)."""

from .cache import memoize

CALLS = []

# what the provider answers today, per 1 USD
_PROVIDER = {"USD": 1.0, "EUR": 0.92, "AOA": 912.5}


def fetch_rate(currency):
    CALLS.append(currency)
    try:
        return _PROVIDER[currency]
    except KeyError:
        raise ValueError(f"no rate for {currency}") from None


@memoize(ttl=600)
def rate(currency):
    return fetch_rate(currency)
