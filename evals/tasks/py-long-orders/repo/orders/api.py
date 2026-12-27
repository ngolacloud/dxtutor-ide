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
