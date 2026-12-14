"""Product base prices, in USD cents."""

PRODUCTS = {"kettle": 2999, "mug": 850, "teapot": 4500}


def base_price(product_id):
    try:
        return PRODUCTS[product_id]
    except KeyError:
        raise KeyError(f"unknown product {product_id}") from None
