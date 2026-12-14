use inventory::{place_order, Sku, Stock};

#[test]
fn an_order_takes_the_stock() {
    let mut s = Stock::new();
    s.receive(Sku::parse("ABC-1234").unwrap(), 5);
    let lines = place_order(&mut s, "ABC-1234 x3\n").unwrap();
    assert_eq!(lines.len(), 1);
    assert_eq!(s.level(&Sku::parse("ABC-1234").unwrap()), Some(2));
}

#[test]
fn errors_say_what_went_wrong() {
    let mut s = Stock::new();
    s.receive(Sku::parse("ABC-1234").unwrap(), 1);
    assert_eq!(place_order(&mut s, "ABC-1234 x2").unwrap_err().to_string(), "out of stock: ABC-1234 wanted 2, 1 left");
    assert_eq!(place_order(&mut s, "abc-1").unwrap_err().to_string(), "bad SKU \"abc-1\": expected ABC-1234");
}
