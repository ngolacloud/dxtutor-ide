# API

## `place_order(store, order_id, total)`

Creates an order in the state `placed`. `total` in integer cents. Raises `OrderError` if the id is taken or the total
is not a positive integer. Audit: `placed`.

## `pay_order(store, order_id)`

Takes an order from `placed` to `paid`. Raises `OrderError` from any other state. Audit: `paid`.

## `cancel_order(store, order_id, reason)`

Cancels a `placed` or `paid` order; what was paid and not yet refunded is refunded first. Raises `OrderError` from any
other state. Audit: `cancelled`, after `refunded` when there was something to give back.

## `refund(store, order_id, amount)`

Gives back `amount` (integer cents) of a `paid` order, up to what is left; with nothing left the state is `refunded`.
Raises `OrderError` otherwise. Audit: `refunded`.

## `history(store, order_id)`

The audit entries of an order, oldest first. Raises `OrderError` if it does not exist.
