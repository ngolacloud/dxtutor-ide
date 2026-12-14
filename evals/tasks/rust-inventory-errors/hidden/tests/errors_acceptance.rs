use inventory::{parse_order, place_order, Error, Sku, Stock};

fn stock() -> Stock {
    let mut s = Stock::new();
    s.receive(Sku::parse("ABC-1234").unwrap(), 5);
    s.receive(Sku::parse("XYZ-0001").unwrap(), 1);
    s
}

#[test]
fn acceptance_each_failure_is_its_variant() {
    let mut s = stock();
    assert_eq!(Sku::parse("abc-1").unwrap_err(), Error::BadSku("abc-1".into()));
    assert_eq!(
        parse_order("ABC-1234 x3\n\nABC-1234 xmany").unwrap_err(),
        Error::BadQuantity { line: 3, text: "many".into() }
    );
    assert_eq!(parse_order("ABC-1234 x0").unwrap_err(), Error::BadQuantity { line: 1, text: "0".into() });
    assert_eq!(place_order(&mut s, "QQQ-9999").unwrap_err(), Error::UnknownSku("QQQ-9999".into()));
    assert_eq!(
        place_order(&mut s, "ABC-1234 x2\nXYZ-0001 x4").unwrap_err(),
        Error::OutOfStock { sku: "XYZ-0001".into(), wanted: 4, left: 1 }
    );
    // nothing was taken
    assert_eq!(s.level(&Sku::parse("ABC-1234").unwrap()), Some(5));
    let left: Result<u32, Error> = s.take(&Sku::parse("ABC-1234").unwrap(), 5);
    assert_eq!(left, Ok(0));
}

#[test]
fn acceptance_the_messages_are_today_s() {
    let cases = [
        (Error::BadSku("abc-1".into()), "bad SKU \"abc-1\": expected ABC-1234"),
        (Error::BadQuantity { line: 3, text: "many".into() }, "line 3: bad quantity \"many\""),
        (Error::UnknownSku("QQQ-9999".into()), "unknown SKU QQQ-9999"),
        (Error::OutOfStock { sku: "XYZ-0001".into(), wanted: 4, left: 1 }, "out of stock: XYZ-0001 wanted 4, 1 left"),
    ];
    for (e, msg) in cases {
        assert_eq!(e.to_string(), msg);
    }
}

#[test]
fn acceptance_it_is_a_std_error() {
    fn boxed(e: Error) -> Box<dyn std::error::Error + Send + Sync> {
        Box::new(e)
    }
    let b = boxed(Error::UnknownSku("A".into()));
    assert_eq!(b.to_string(), "unknown SKU A");
    let e: Error = Sku::parse("nope").unwrap_err();
    assert!(matches!(e, Error::BadSku(ref t) if t == "nope"));
    let cloned = e.clone();
    assert_eq!(format!("{cloned:?}").contains("BadSku"), true);
}
