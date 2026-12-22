//! Validação mínima de JSON Schema para o input das ferramentas.
//!
//! Com `eager_input_streaming` o servidor deixa de validar o input, e um JSON cortado
//! pode até parecer um objecto válido — por isso **todo** o input é validado contra o
//! schema da ferramenta antes de ela correr. Cobre o subconjunto que as nossas
//! ferramentas usam: `type` (ou lista de tipos), `required`, `properties`,
//! `additionalProperties: false`, `items`, `enum`, `minimum`/`maximum`.

use serde_json::Value;

/// Repairs the slips a model makes in a tool's input that leave no doubt about what it meant, so that the call
/// runs instead of coming back refused (a small local model makes them all the time; it then loops on the
/// refusal): a number, a boolean, a list or an object written as text (`"15"`, `"true"`, `"[{…}]"`), a value of a
/// list of names with other separators (`project-board` for `project.board`), and an optional number set to 0
/// below its minimum — the model's way of saying «none» (`end: 0` for a file that does not exist yet). Only what
/// the schema says is repaired: anything else stays, and [`validate`] says why. Returns what was repaired.
pub fn repair(schema: &Value, v: &mut Value) -> Vec<String> {
    let mut done = vec![];
    fix(schema, v, "input", &mut done);
    done
}

fn fix(s: &Value, v: &mut Value, path: &str, done: &mut Vec<String>) {
    if let (Some(t), Some(text)) = (s["type"].as_str(), v.as_str()) {
        let text = text.trim();
        let parsed = match t {
            "integer" => text.parse::<i64>().ok().map(Value::from),
            "number" => text
                .parse::<f64>()
                .ok()
                .and_then(|x| serde_json::Number::from_f64(x).map(Value::Number)),
            "boolean" => match text {
                "true" => Some(Value::Bool(true)),
                "false" => Some(Value::Bool(false)),
                _ => None,
            },
            "array" | "object" => serde_json::from_str::<Value>(text)
                .ok()
                .filter(|p| type_ok(t, p)),
            _ => None,
        };
        if let Some(p) = parsed {
            done.push(format!("{path}: {t} escrito como texto"));
            *v = p;
        }
    }
    if let (Some(opts), Some(text)) = (s["enum"].as_array(), v.as_str()) {
        if !opts.contains(v) {
            let norm = |x: &str| x.trim().to_lowercase().replace(['-', '_', ' ', '/'], ".");
            let want = norm(text);
            if let Some(o) = opts
                .iter()
                .find(|o| o.as_str().map(norm).as_deref() == Some(want.as_str()))
            {
                done.push(format!("{path}: «{text}» é {o}"));
                *v = o.clone();
            }
        }
    }
    if let Some(obj) = v.as_object_mut() {
        let required: Vec<&str> = s["required"]
            .as_array()
            .map(|r| r.iter().filter_map(Value::as_str).collect())
            .unwrap_or_default();
        if let Some(props) = s["properties"].as_object() {
            let mut drop = vec![];
            for (k, val) in obj.iter_mut() {
                let Some(ps) = props.get(k) else { continue };
                let p = format!("{path}.{k}");
                fix(ps, val, &p, done);
                let below = matches!((val.as_f64(), ps["minimum"].as_f64()), (Some(x), Some(m)) if x == 0.0 && m > 0.0);
                if below && !required.contains(&k.as_str()) {
                    drop.push((k.clone(), p));
                }
            }
            for (k, p) in drop {
                obj.remove(&k);
                done.push(format!("{p}: 0 opcional retirado"));
            }
        }
    }
    if let (Some(arr), Some(items)) = (v.as_array_mut(), s.get("items")) {
        for (i, it) in arr.iter_mut().enumerate() {
            fix(items, it, &format!("{path}[{i}]"), done);
        }
    }
}

/// `Ok(())` ou a primeira violação, com o caminho (`input.path: …`).
pub fn validate(schema: &Value, v: &Value) -> Result<(), String> {
    check(schema, v, "input")
}

fn type_ok(t: &str, v: &Value) -> bool {
    match t {
        "string" => v.is_string(),
        "integer" => v.is_i64() || v.is_u64(),
        "number" => v.is_number(),
        "boolean" => v.is_boolean(),
        "array" => v.is_array(),
        "object" => v.is_object(),
        "null" => v.is_null(),
        _ => true, // tipos desconhecidos não bloqueiam
    }
}

fn kind(v: &Value) -> &'static str {
    match v {
        Value::Null => "null",
        Value::Bool(_) => "boolean",
        Value::Number(n) if n.is_i64() || n.is_u64() => "integer",
        Value::Number(_) => "number",
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    }
}

fn check(s: &Value, v: &Value, path: &str) -> Result<(), String> {
    match &s["type"] {
        Value::String(t) if !type_ok(t, v) => {
            return Err(format!("{path}: esperado {t}, recebido {}", kind(v)));
        }
        Value::Array(ts) if !ts.iter().filter_map(Value::as_str).any(|t| type_ok(t, v)) => {
            return Err(format!("{path}: tipo {} não permitido", kind(v)));
        }
        _ => {}
    }
    if let Some(opts) = s["enum"].as_array() {
        if !opts.contains(v) {
            return Err(format!("{path}: valor fora de {}", s["enum"]));
        }
    }
    if let Some(x) = v.as_f64() {
        if let Some(min) = s["minimum"].as_f64() {
            if x < min {
                return Err(format!("{path}: {x} < mínimo {min}"));
            }
        }
        if let Some(max) = s["maximum"].as_f64() {
            if x > max {
                return Err(format!("{path}: {x} > máximo {max}"));
            }
        }
    }
    if let Some(obj) = v.as_object() {
        if let Some(req) = s["required"].as_array() {
            for k in req.iter().filter_map(Value::as_str) {
                if !obj.contains_key(k) {
                    return Err(format!("{path}.{k}: obrigatório"));
                }
            }
        }
        let props = s["properties"].as_object();
        for (k, val) in obj {
            match props.and_then(|p| p.get(k)) {
                Some(ps) => check(ps, val, &format!("{path}.{k}"))?,
                None if s["additionalProperties"] == Value::Bool(false) => {
                    return Err(format!("{path}.{k}: propriedade não permitida"));
                }
                None => {}
            }
        }
    }
    if let (Some(arr), Some(items)) = (v.as_array(), s.get("items")) {
        for (i, it) in arr.iter().enumerate() {
            check(items, it, &format!("{path}[{i}]"))?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn schema() -> Value {
        json!({
            "type": "object",
            "properties": {
                "path": {"type": "string"},
                "limit": {"type": "integer", "minimum": 1, "maximum": 2000},
                "mode": {"enum": ["a", "b"]},
                "files": {"type": "array", "items": {"type": "string"}}
            },
            "required": ["path"],
            "additionalProperties": false
        })
    }

    #[test]
    fn accepts_valid_input() {
        assert!(validate(
            &schema(),
            &json!({"path": "a.rs", "limit": 10, "mode": "a", "files": ["x"]})
        )
        .is_ok());
    }

    #[test]
    fn reports_the_first_violation_with_its_path() {
        let s = schema();
        assert_eq!(
            validate(&s, &json!({})).unwrap_err(),
            "input.path: obrigatório"
        );
        assert_eq!(
            validate(&s, &json!({"path": 3})).unwrap_err(),
            "input.path: esperado string, recebido integer"
        );
        assert!(validate(&s, &json!({"path": "a", "limit": 0}))
            .unwrap_err()
            .contains("mínimo"));
        assert!(validate(&s, &json!({"path": "a", "limit": 1.5}))
            .unwrap_err()
            .contains("esperado integer"));
        assert!(validate(&s, &json!({"path": "a", "mode": "z"}))
            .unwrap_err()
            .contains("valor fora"));
        assert_eq!(
            validate(&s, &json!({"path": "a", "files": ["x", 2]})).unwrap_err(),
            "input.files[1]: esperado string, recebido integer"
        );
        assert_eq!(
            validate(&s, &json!({"path": "a", "extra": 1})).unwrap_err(),
            "input.extra: propriedade não permitida"
        );
        assert!(validate(&s, &json!("texto")).is_err());
    }

    #[test]
    fn repair_fixes_only_the_slips_that_leave_no_doubt() {
        // the slips a small model made in the app (2026-12-22): numbers and a list as text, a 0 for «no lines yet»
        let plan = json!({
            "type": "object",
            "properties": {
                "plan": {"type": "string"},
                "steps": {"type": "array", "items": {"type": "object", "properties": {
                    "text": {"type": "string"},
                    "files": {"type": "array", "items": {"type": "object", "properties": {
                        "path": {"type": "string"},
                        "start": {"type": "integer", "minimum": 1},
                        "end": {"type": "integer", "minimum": 1}
                    }, "required": ["path"], "additionalProperties": false}}
                }, "required": ["text"], "additionalProperties": false}}
            },
            "required": ["plan"],
            "additionalProperties": false
        });
        let mut v = json!({"plan": "p", "steps": "[{\"text\": \"cria\", \"files\": [{\"path\": \"src/lib.rs\", \"start\": 1, \"end\": 0}]}]"});
        assert!(validate(&plan, &v).is_err());
        let done = repair(&plan, &mut v);
        assert_eq!(done.len(), 2, "{done:?}");
        validate(&plan, &v).unwrap();
        assert_eq!(
            v["steps"][0]["files"][0],
            json!({"path": "src/lib.rs", "start": 1})
        );

        let s = schema();
        let mut v = json!({"path": "a.rs", "limit": " 15 ", "mode": "A"});
        repair(&s, &mut v);
        assert_eq!(v, json!({"path": "a.rs", "limit": 15, "mode": "a"}));
        // a required 0, text that is no number, a name that is no option: left for validate to refuse
        let req = json!({"type": "object", "properties": {"end": {"type": "integer", "minimum": 1}}, "required": ["end"]});
        let mut v = json!({"end": 0});
        assert!(repair(&req, &mut v).is_empty());
        assert!(validate(&req, &v).is_err());
        let mut v = json!({"path": "a.rs", "limit": "quinze", "mode": "codebase-onboarding"});
        assert!(repair(&s, &mut v).is_empty());
        assert!(validate(&s, &v).is_err());
        // a string the schema wants stays a string, even when it looks like a number
        let mut v = json!({"path": "15"});
        assert!(repair(&s, &mut v).is_empty());
        let e = json!({"type": "object", "properties": {"action": {"enum": ["project.board", "git.log"]}}});
        let mut v = json!({"action": "project-board"});
        repair(&e, &mut v);
        assert_eq!(v["action"], "project.board");
    }

    #[test]
    fn type_lists_and_open_objects() {
        let s = json!({"type": "object", "properties": {"x": {"type": ["string", "null"]}}});
        assert!(validate(&s, &json!({"x": null, "outra": 1})).is_ok());
        assert!(validate(&s, &json!({"x": 1})).is_err());
    }
}
