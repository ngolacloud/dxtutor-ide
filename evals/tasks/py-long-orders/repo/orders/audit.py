"""The audit of the orders: who reads it relies on every change being here."""


def record(store, order_id, event, **details):
    store.audit.append({"order": order_id, "event": event, **details})
