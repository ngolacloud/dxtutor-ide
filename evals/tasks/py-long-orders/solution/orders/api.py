from orders import audit
from orders.errors import OrderError


def _cents(amount):
    if type(amount) is not int or amount <= 0:
        raise OrderError(f"not an amount in cents: {amount!r}")
    return amount


def place_order(store, order_id, total):
    if order_id in store.orders:
        raise OrderError(f"order {order_id} exists")
    store.orders[order_id] = {"id": order_id, "total": _cents(total), "state": "placed"}
    audit.record(store, order_id, "placed", total=total)
    return store.orders[order_id]


def pay_order(store, order_id):
    order = store.get(order_id)
    if order["state"] != "placed":
        raise OrderError(f"order {order_id} is {order['state']}")
    order["state"] = "paid"
    audit.record(store, order_id, "paid", amount=order["total"])
    return order


def _left(order):
    return order["total"] - order.get("refunded", 0)


def refund(store, order_id, amount):
    order = store.get(order_id)
    if order["state"] != "paid":
        raise OrderError(f"order {order_id} is {order['state']}")
    if _cents(amount) > _left(order):
        raise OrderError(f"order {order_id} has only {_left(order)} left to refund")
    order["refunded"] = order.get("refunded", 0) + amount
    audit.record(store, order_id, "refunded", amount=amount)
    if _left(order) == 0:
        order["state"] = "refunded"
    return order


def cancel_order(store, order_id, reason):
    order = store.get(order_id)
    if order["state"] not in ("placed", "paid"):
        raise OrderError(f"order {order_id} is {order['state']}")
    if order["state"] == "paid":
        refund(store, order_id, _left(order))
    order["state"] = "cancelled"
    audit.record(store, order_id, "cancelled", reason=reason)
    return order


def history(store, order_id):
    store.get(order_id)
    return [entry for entry in store.audit if entry["order"] == order_id]
