//! H7 — MCP elicitation (spec 2025-06-18): a server asks the PERSON for a few values in the middle of a tool call
//! (`elicitation/create` `{message, requestedSchema}`) and gets `{action: accept|decline|cancel, content?}`.
//!
//! The client declares the capability only when someone can answer (the desktop app: an [`Elicitor`]); without it a
//! server's request is answered «not supported», as before. The form is a flat object of primitive fields — text
//! (with `email`/`uri`/`date`/`date-time`), number/integer, boolean and a list of choices — and both the form and
//! the answer are checked here: a schema outside that subset is refused (`-32602`), and an accepted answer must fit
//! the form (types, required fields, limits, choices) or it is not sent. PURE: no I/O.

use std::collections::BTreeMap;
use std::sync::Arc;

use serde::Serialize;
use serde_json::{json, Map, Value};

/// At most this many fields, this long a message, this long a text value.
pub const MAX_FIELDS: usize = 20;
pub const MAX_MESSAGE: usize = 2000;
pub const MAX_TEXT: usize = 4000;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Kind {
    Text {
        #[serde(skip_serializing_if = "Option::is_none")]
        format: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        min_length: Option<u64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        max_length: Option<u64>,
    },
    Number {
        integer: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        minimum: Option<f64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        maximum: Option<f64>,
    },
    Boolean,
    /// the values and, for each, what the person reads
    Choice {
        options: Vec<(String, String)>,
    },
    /// several of the values (a list), between `min_items` and `max_items` of them
    MultiChoice {
        options: Vec<(String, String)>,
        #[serde(skip_serializing_if = "Option::is_none")]
        min_items: Option<u64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        max_items: Option<u64>,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Field {
    pub name: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub required: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub default: Option<Value>,
    /// what each choice means (its value → the `description` of its `oneOf`/`anyOf` entry), when the server says it
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub hints: BTreeMap<String, String>,
    pub kind: Kind,
}

/// What a server asks: who, why, and the form.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub server: String,
    pub message: String,
    pub fields: Vec<Field>,
}

/// What the person did.
#[derive(Debug, Clone, PartialEq)]
pub enum Answer {
    Accept(Map<String, Value>),
    Decline,
    Cancel,
}

impl Answer {
    /// The `elicitation/create` result.
    pub fn result(&self) -> Value {
        match self {
            Answer::Accept(c) => json!({ "action": "accept", "content": c }),
            Answer::Decline => json!({ "action": "decline" }),
            Answer::Cancel => json!({ "action": "cancel" }),
        }
    }
}

/// Who answers a server's request (the desktop app shows the form to the person). Blocks until there is an answer.
pub type Elicitor = Arc<dyn Fn(&Request) -> Answer + Send + Sync>;

fn text_of(v: &Value, max: usize) -> Option<String> {
    v.as_str()
        .map(|s| s.trim().chars().take(max).collect::<String>())
        .filter(|s| !s.is_empty())
}

/// The choices of a field (or of a list's `items`): `enum` (with the old `enumNames` for what the person reads) or
/// the titled form of the 2025-11-25 specification, `oneOf`/`anyOf` of `{const, title}`.
fn options_of(name: &str, p: &Value) -> Result<Vec<(String, String)>, String> {
    let options: Vec<(String, String)> = if let Some(e) = p.get("enum") {
        let values: Vec<String> = e
            .as_array()
            .ok_or_else(|| format!("{name}: enum must be a list"))?
            .iter()
            .map(|v| v.as_str().map(String::from))
            .collect::<Option<_>>()
            .ok_or_else(|| format!("{name}: only text choices"))?;
        let names: Vec<String> = p["enumNames"]
            .as_array()
            .map(|a| {
                a.iter()
                    .map(|v| v.as_str().unwrap_or("").to_string())
                    .collect()
            })
            .unwrap_or_default();
        values
            .iter()
            .enumerate()
            .map(|(i, v)| {
                let label = names.get(i).filter(|s| !s.trim().is_empty()).cloned();
                (v.clone(), label.unwrap_or_else(|| v.clone()))
            })
            .collect()
    } else {
        let list = p
            .get("oneOf")
            .or_else(|| p.get("anyOf"))
            .and_then(|v| v.as_array())
            .ok_or_else(|| format!("{name}: choices need enum, oneOf or anyOf"))?;
        list.iter()
            .map(|o| {
                let v = o["const"].as_str()?.to_string();
                let label = text_of(&o["title"], 200).unwrap_or_else(|| v.clone());
                Some((v, label))
            })
            .collect::<Option<_>>()
            .ok_or_else(|| format!("{name}: each choice is a text const with a title"))?
    };
    if options.is_empty() || options.len() > 50 {
        return Err(format!("{name}: between 1 and 50 choices"));
    }
    let mut seen = std::collections::BTreeSet::new();
    if !options.iter().all(|(v, _)| seen.insert(v.as_str())) {
        return Err(format!("{name}: a choice appears twice"));
    }
    Ok(options)
}

/// What each choice of a titled list means (`oneOf`/`anyOf` of `{const, title, description}`).
fn hints_of(p: &Value) -> BTreeMap<String, String> {
    p.get("oneOf")
        .or_else(|| p.get("anyOf"))
        .and_then(|v| v.as_array())
        .into_iter()
        .flatten()
        .filter_map(|o| {
            Some((
                o["const"].as_str()?.to_string(),
                text_of(&o["description"], 500)?,
            ))
        })
        .collect()
}

/// The request of `server` with `params`, or why it is not one we can show.
pub fn parse(server: &str, params: &Value) -> Result<Request, String> {
    let message = text_of(&params["message"], MAX_MESSAGE).ok_or("the request has no message")?;
    let schema = &params["requestedSchema"];
    if schema["type"].as_str() != Some("object") {
        return Err("requestedSchema must be an object".into());
    }
    let props = schema["properties"]
        .as_object()
        .ok_or("requestedSchema has no properties")?;
    if props.is_empty() || props.len() > MAX_FIELDS {
        return Err(format!("between 1 and {MAX_FIELDS} fields"));
    }
    let required: Vec<&str> = schema["required"]
        .as_array()
        .map(|a| a.iter().filter_map(|v| v.as_str()).collect())
        .unwrap_or_default();
    if let Some(r) = required.iter().find(|r| !props.contains_key(**r)) {
        return Err(format!("required field {r} is not in the form"));
    }
    let mut fields = vec![];
    for (name, p) in props {
        if name.is_empty() || name.len() > 64 {
            return Err("a field name of 1 to 64 characters".into());
        }
        let num = |k: &str| p.get(k).and_then(|v| v.as_f64());
        let len = |k: &str| p.get(k).and_then(|v| v.as_u64());
        let kind = match p["type"].as_str() {
            Some("string") if p.get("enum").is_some() || p.get("oneOf").is_some() => Kind::Choice {
                options: options_of(name, p)?,
            },
            Some("string") => {
                let format = p["format"].as_str().map(String::from);
                if let Some(f) = &format {
                    if !["email", "uri", "date", "date-time"].contains(&f.as_str()) {
                        return Err(format!("{name}: unknown format {f}"));
                    }
                }
                Kind::Text {
                    format,
                    min_length: len("minLength"),
                    max_length: len("maxLength"),
                }
            }
            Some(t @ ("number" | "integer")) => Kind::Number {
                integer: t == "integer",
                minimum: num("minimum"),
                maximum: num("maximum"),
            },
            Some("boolean") => Kind::Boolean,
            Some("array") => {
                let options = options_of(name, &p["items"])?;
                let (min_items, max_items) = (len("minItems"), len("maxItems"));
                if min_items.zip(max_items).is_some_and(|(a, b)| a > b)
                    || min_items.is_some_and(|a| a as usize > options.len())
                {
                    return Err(format!("{name}: minItems/maxItems that no answer fits"));
                }
                Kind::MultiChoice {
                    options,
                    min_items,
                    max_items,
                }
            }
            other => {
                return Err(format!(
                    "{name}: only text, number, integer, boolean, choices and lists of choices (not {})",
                    other.unwrap_or("a nested value")
                ))
            }
        };
        fields.push(Field {
            name: name.clone(),
            title: text_of(&p["title"], 200).unwrap_or_else(|| name.clone()),
            description: text_of(&p["description"], MAX_MESSAGE),
            required: required.contains(&name.as_str()),
            default: p.get("default").filter(|d| !d.is_null()).cloned(),
            hints: hints_of(if p["type"] == "array" { &p["items"] } else { p }),
            kind,
        });
    }
    Ok(Request {
        server: server.to_string(),
        message,
        fields,
    })
}

fn date_ok(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 10
        && b[4] == b'-'
        && b[7] == b'-'
        && s[..4].bytes().all(|c| c.is_ascii_digit())
        && s[5..7].parse::<u8>().is_ok_and(|m| (1..=12).contains(&m))
        && s[8..10].parse::<u8>().is_ok_and(|d| (1..=31).contains(&d))
}

fn format_ok(format: &str, s: &str) -> bool {
    match format {
        "email" => s.split_once('@').is_some_and(|(a, d)| {
            !a.is_empty() && d.contains('.') && !s.contains(char::is_whitespace)
        }),
        "uri" => s.split_once("://").is_some_and(|(sc, rest)| {
            !sc.is_empty()
                && sc
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c))
                && !rest.is_empty()
                && !s.contains(char::is_whitespace)
        }),
        "date" => date_ok(s),
        "date-time" => {
            s.len() >= 16 && date_ok(&s[..10]) && matches!(s.as_bytes()[10], b'T' | b't' | b' ')
        }
        _ => true,
    }
}

/// The content the person accepted, checked against the form: only its fields, each of its type and within its
/// limits, every required one present. An empty text of an optional field is left out.
pub fn validate(req: &Request, content: &Value) -> Result<Map<String, Value>, String> {
    let given = content
        .as_object()
        .ok_or_else(crate::text::form_not_object)?;
    if let Some(k) = given
        .keys()
        .find(|k| !req.fields.iter().any(|f| &f.name == *k))
    {
        return Err(crate::text::form_no_field(k));
    }
    let mut out = Map::new();
    for f in &req.fields {
        let v = given.get(&f.name).filter(|v| !v.is_null());
        let v = match v {
            Some(Value::String(s))
                if s.trim().is_empty() && !matches!(f.kind, Kind::Choice { .. }) =>
            {
                None
            }
            Some(Value::Array(a)) if a.is_empty() => None,
            other => other,
        };
        let Some(v) = v else {
            if f.required {
                return Err(crate::text::form_required(&f.title));
            }
            continue;
        };
        let ok = match &f.kind {
            Kind::Text {
                format,
                min_length,
                max_length,
            } => {
                let s = v.as_str().ok_or_else(|| crate::text::form_text(&f.title))?;
                let n = s.chars().count() as u64;
                if n > MAX_TEXT as u64 || max_length.is_some_and(|m| n > m) {
                    return Err(crate::text::form_too_long(&f.title));
                }
                if min_length.is_some_and(|m| n < m) {
                    return Err(crate::text::form_too_short(&f.title));
                }
                if let Some(fm) = format {
                    if !format_ok(fm, s.trim()) {
                        return Err(crate::text::form_bad_format(&f.title, fm));
                    }
                }
                Value::String(s.to_string())
            }
            Kind::Number {
                integer,
                minimum,
                maximum,
            } => {
                let x = v
                    .as_f64()
                    .ok_or_else(|| crate::text::form_number(&f.title))?;
                if *integer && x.fract() != 0.0 {
                    return Err(crate::text::form_whole(&f.title));
                }
                if minimum.is_some_and(|m| x < m) || maximum.is_some_and(|m| x > m) {
                    return Err(crate::text::form_range(&f.title));
                }
                if *integer {
                    json!(x as i64)
                } else {
                    json!(x)
                }
            }
            Kind::Boolean => Value::Bool(
                v.as_bool()
                    .ok_or_else(|| crate::text::form_bool(&f.title))?,
            ),
            Kind::Choice { options } => {
                let s = v
                    .as_str()
                    .ok_or_else(|| crate::text::form_choice(&f.title))?;
                if !options.iter().any(|(o, _)| o == s) {
                    return Err(crate::text::form_not_choice(&f.title));
                }
                Value::String(s.to_string())
            }
            Kind::MultiChoice {
                options,
                min_items,
                max_items,
            } => {
                let a = v
                    .as_array()
                    .ok_or_else(|| crate::text::form_list(&f.title))?;
                let mut picked: Vec<String> = vec![];
                for x in a {
                    let s = x
                        .as_str()
                        .filter(|s| options.iter().any(|(o, _)| o == s))
                        .ok_or_else(|| crate::text::form_not_choice(&f.title))?;
                    if picked.iter().any(|p| p == s) {
                        return Err(crate::text::form_twice(&f.title));
                    }
                    picked.push(s.to_string());
                }
                let n = picked.len() as u64;
                if min_items.is_some_and(|m| n < m) {
                    return Err(crate::text::form_too_few(&f.title));
                }
                if max_items.is_some_and(|m| n > m) {
                    return Err(crate::text::form_too_many(&f.title));
                }
                json!(picked)
            }
        };
        out.insert(f.name.clone(), ok);
    }
    Ok(out)
}

/// The JSON-RPC response to a server's `elicitation/create` with `id`: the person's answer (an accepted answer that
/// does not fit the form is sent as `cancel`), or an error when the form is not one we show.
pub fn respond(elicitor: &Elicitor, server: &str, id: &Value, params: &Value) -> Value {
    match parse(server, params) {
        Ok(req) => {
            let answer = match elicitor(&req) {
                Answer::Accept(c) => match validate(&req, &Value::Object(c)) {
                    Ok(c) => Answer::Accept(c),
                    Err(_) => Answer::Cancel,
                },
                other => other,
            };
            json!({ "jsonrpc": "2.0", "id": id, "result": answer.result() })
        }
        Err(e) => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32602, "message": e } }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn form() -> Value {
        json!({
            "message": "Which account should I use?",
            "requestedSchema": {
                "type": "object",
                "properties": {
                    "email": {"type": "string", "format": "email", "title": "Email"},
                    "seats": {"type": "integer", "minimum": 1, "maximum": 10},
                    "plan": {"type": "string", "enum": ["free", "pro"], "enumNames": ["Free", "Pro"]},
                    "notify": {"type": "boolean", "default": true},
                    "note": {"type": "string", "maxLength": 5}
                },
                "required": ["email", "plan"]
            }
        })
    }

    #[test]
    fn a_flat_form_of_primitive_fields_is_read() {
        let r = parse("crm", &form()).unwrap();
        assert_eq!(r.server, "crm");
        assert_eq!(r.fields.len(), 5);
        let plan = r.fields.iter().find(|f| f.name == "plan").unwrap();
        assert!(plan.required);
        assert_eq!(
            plan.kind,
            Kind::Choice {
                options: vec![("free".into(), "Free".into()), ("pro".into(), "Pro".into())]
            }
        );
        let notify = r.fields.iter().find(|f| f.name == "notify").unwrap();
        assert_eq!(notify.default, Some(json!(true)));
        assert!(!notify.required);
    }

    /// What Claude Code's adapter sends for `AskUserQuestion`: each choice says what it means, and a text field takes
    /// another answer. The meanings travel apart, so the choices (and their validation) are what they were.
    #[test]
    fn the_questions_of_an_agent_keep_what_each_choice_means() {
        let r = parse(
            "Claude Code",
            &json!({"mode": "form", "message": "Which database?", "requestedSchema": {"type": "object", "properties": {
                "question_0": {"type": "string", "title": "Database", "oneOf": [
                    {"const": "SQLite", "title": "SQLite", "description": "one file"},
                    {"const": "Postgres", "title": "Postgres"}]},
                "question_0_custom": {"type": "string", "title": "Other", "description": "your own"},
                "question_1": {"type": "array", "title": "Targets", "description": "Which targets?", "items": {"anyOf": [
                    {"const": "mac", "title": "macOS", "description": "Apple silicon"}, {"const": "linux", "title": "Linux"}]}}
            }}}),
        )
        .unwrap();
        let field = |n: &str| r.fields.iter().find(|f| f.name == n).unwrap();
        assert_eq!(
            field("question_0").hints,
            BTreeMap::from([("SQLite".to_string(), "one file".to_string())])
        );
        assert_eq!(field("question_1").hints["mac"], "Apple silicon");
        assert!(field("question_0_custom").hints.is_empty());
        assert!(serde_json::to_value(field("question_0_custom"))
            .unwrap()
            .get("hints")
            .is_none());
        assert!(validate(
            &r,
            &json!({"question_0": "SQLite", "question_1": ["mac", "linux"]})
        )
        .is_ok());
        assert!(validate(&r, &json!({"question_0_custom": "DuckDB"})).is_ok());
        assert!(validate(&r, &json!({"question_0": "Oracle"})).is_err());
    }

    #[test]
    fn what_is_not_a_flat_form_is_refused() {
        for (p, why) in [
            (
                json!({"requestedSchema": {"type": "object", "properties": {"a": {"type": "string"}}}}),
                "message",
            ),
            (
                json!({"message": "m", "requestedSchema": {"type": "array"}}),
                "object",
            ),
            (
                json!({"message": "m", "requestedSchema": {"type": "object", "properties": {"a": {"type": "object"}}}}),
                "only text",
            ),
            (
                json!({"message": "m", "requestedSchema": {"type": "object", "properties": {"a": {"type": "string", "format": "password"}}}}),
                "format",
            ),
            (
                json!({"message": "m", "requestedSchema": {"type": "object", "properties": {"a": {"type": "string"}}, "required": ["b"]}}),
                "required",
            ),
            (
                json!({"message": "m", "requestedSchema": {"type": "object", "properties": {}}}),
                "fields",
            ),
        ] {
            let e = parse("s", &p).unwrap_err();
            assert!(e.contains(why), "{e}");
        }
    }

    #[test]
    fn an_answer_must_fit_the_form() {
        let r = parse("crm", &form()).unwrap();
        let ok = validate(
            &r,
            &json!({"email": "a@b.co", "plan": "pro", "seats": 3.0, "note": ""}),
        )
        .unwrap();
        assert_eq!(ok["seats"], json!(3));
        assert!(
            !ok.contains_key("note"),
            "an empty optional text is left out"
        );
        for (c, why) in [
            (json!({"plan": "pro"}), "required"),
            (json!({"email": "nope", "plan": "pro"}), "valid email"),
            (json!({"email": "a@b.co", "plan": "gold"}), "choices"),
            (
                json!({"email": "a@b.co", "plan": "pro", "seats": 11}),
                "range",
            ),
            (
                json!({"email": "a@b.co", "plan": "pro", "seats": 1.5}),
                "whole",
            ),
            (
                json!({"email": "a@b.co", "plan": "pro", "note": "toolong"}),
                "too long",
            ),
            (
                json!({"email": "a@b.co", "plan": "pro", "notify": "yes"}),
                "yes or no",
            ),
            (
                json!({"email": "a@b.co", "plan": "pro", "token": "x"}),
                "not a field",
            ),
        ] {
            let e = validate(&r, &c).unwrap_err();
            assert!(e.contains(why), "{c}: {e}");
        }
        assert!(format_ok("date", "2026-12-14") && !format_ok("date", "2026-13-01"));
        assert!(
            format_ok("date-time", "2026-12-14T08:30:00Z") && format_ok("uri", "https://x.y/z")
        );
    }

    #[test]
    fn the_response_carries_the_persons_answer_or_the_error() {
        let accept: Elicitor = Arc::new(|r: &Request| {
            assert_eq!(r.message, "Which account should I use?");
            let mut m = Map::new();
            m.insert("email".into(), json!("a@b.co"));
            m.insert("plan".into(), json!("free"));
            Answer::Accept(m)
        });
        let r = respond(&accept, "crm", &json!(7), &form());
        assert_eq!(r["id"], 7);
        assert_eq!(r["result"]["action"], "accept");
        assert_eq!(r["result"]["content"]["plan"], "free");
        let decline: Elicitor = Arc::new(|_| Answer::Decline);
        assert_eq!(
            respond(&decline, "crm", &json!(1), &form())["result"],
            json!({"action": "decline"})
        );
        // an accepted answer that does not fit is never sent
        let bad: Elicitor = Arc::new(|_| Answer::Accept(Map::new()));
        assert_eq!(
            respond(&bad, "crm", &json!(1), &form())["result"],
            json!({"action": "cancel"})
        );
        let e = respond(&decline, "crm", &json!(2), &json!({"message": "m"}));
        assert_eq!(e["error"]["code"], -32602);
    }

    /// The selects of the 2025-11-25 specification, as the reference `server-everything` sends them: titled single
    /// choice (`oneOf`), lists of choices with and without titles (`items.enum`, `items.anyOf`), `minItems`/`maxItems`.
    #[test]
    fn the_selects_of_the_newer_specification_are_read_and_checked() {
        let params = json!({
            "message": "Pick",
            "requestedSchema": {"type": "object", "required": ["hero"], "properties": {
                "hero": {"type": "string", "title": "Hero", "oneOf": [
                    {"const": "hero-1", "title": "Superman"}, {"const": "hero-2", "title": "Green Lantern"}],
                    "default": "hero-1"},
                "tools": {"type": "array", "title": "Instruments", "minItems": 1, "maxItems": 2,
                    "items": {"type": "string", "enum": ["Guitar", "Piano", "Drums"]}, "default": ["Guitar"]},
                "fish": {"type": "array", "title": "Fish",
                    "items": {"anyOf": [{"const": "fish-1", "title": "Tuna"}, {"const": "fish-2", "title": "Salmon"}]}}
            }}
        });
        let r = parse("everything", &params).unwrap();
        let by = |n: &str| r.fields.iter().find(|f| f.name == n).unwrap().kind.clone();
        assert_eq!(
            by("hero"),
            Kind::Choice {
                options: vec![
                    ("hero-1".into(), "Superman".into()),
                    ("hero-2".into(), "Green Lantern".into())
                ]
            }
        );
        assert_eq!(
            by("tools"),
            Kind::MultiChoice {
                options: ["Guitar", "Piano", "Drums"]
                    .map(|s| (s.into(), s.into()))
                    .to_vec(),
                min_items: Some(1),
                max_items: Some(2)
            }
        );
        assert!(
            matches!(by("fish"), Kind::MultiChoice { ref options, .. } if options[1] == ("fish-2".into(), "Salmon".into()))
        );
        // the wire form of a list of choices
        let wire = serde_json::to_value(&r.fields[2].kind).unwrap();
        assert_eq!(wire["type"], "multiChoice");
        assert_eq!(wire["minItems"], 1);

        let ok = validate(
            &r,
            &json!({"hero": "hero-2", "tools": ["Piano", "Guitar"], "fish": []}),
        )
        .unwrap();
        assert_eq!(ok["tools"], json!(["Piano", "Guitar"]));
        assert!(
            !ok.contains_key("fish"),
            "an empty optional list is left out"
        );
        for (bad, why) in [
            (json!({"hero": "Superman"}), "not one of the choices"),
            (
                json!({"hero": "hero-1", "tools": ["Piano", "Drums", "Guitar"]}),
                "too many",
            ),
            (
                json!({"hero": "hero-1", "tools": ["Piano", "Piano"]}),
                "twice",
            ),
            (
                json!({"hero": "hero-1", "tools": ["Harp"]}),
                "not one of the choices",
            ),
            (json!({"hero": "hero-1", "tools": "Piano"}), "a list"),
        ] {
            let e = validate(&r, &bad).unwrap_err();
            assert!(e.contains(why), "{bad}: {e}");
        }
        // a list of anything else, or limits no answer fits, is still refused
        for props in [
            json!({"x": {"type": "array", "items": {"type": "string"}}}),
            json!({"x": {"type": "array", "minItems": 3, "items": {"enum": ["a", "b"]}}}),
            json!({"x": {"type": "string", "oneOf": [{"const": "a"}, {"const": "a"}]}}),
        ] {
            let p =
                json!({"message": "m", "requestedSchema": {"type": "object", "properties": props}});
            assert!(parse("s", &p).is_err(), "{props}");
        }
    }
}
