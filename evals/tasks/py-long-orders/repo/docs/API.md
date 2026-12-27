# API

## `place_order(store, order_id, total)`

Creates an order in the state `placed`. `total` in integer cents. Raises `OrderError` if the id is taken or the total
is not a positive integer. Audit: `placed`.

## `pay_order(store, order_id)`

Takes an order from `placed` to `paid`. Raises `OrderError` from any other state. Audit: `paid`.
