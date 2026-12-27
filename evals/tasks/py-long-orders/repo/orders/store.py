from orders.errors import OrderError


class Store:
    def __init__(self):
        self.orders = {}
        self.audit = []

    def get(self, order_id):
        try:
            return self.orders[order_id]
        except KeyError:
            raise OrderError(f"no order {order_id}") from None
