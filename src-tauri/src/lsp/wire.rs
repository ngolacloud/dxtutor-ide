//! The protocol on the wire: a message written and read (`Content-Length`), what a server sends us (answers,
//! requests, notifications) and the requests and notifications we send it (ADR-0012 B5a: out of `lsp.rs`; only the
//! visibility changed).

use super::*;

pub(super) fn path_to_uri(p: &str) -> String {
    let mut s = String::from("file://");
    for ch in p.chars() {
        match ch {
            '/' => s.push('/'),
            'a'..='z' | 'A'..='Z' | '0'..='9' | '-' | '_' | '.' | '~' => s.push(ch),
            _ => {
                for b in ch.to_string().as_bytes() {
                    s.push_str(&format!("%{:02X}", b));
                }
            }
        }
    }
    s
}

pub(super) fn write_msg(stdin: &mut ChildStdin, v: &Value) -> std::io::Result<()> {
    let body = serde_json::to_string(v).unwrap_or_default();
    write!(stdin, "Content-Length: {}\r\n\r\n{}", body.len(), body)?;
    stdin.flush()
}

pub(super) fn read_message<R: Read>(r: &mut R) -> Option<Value> {
    let mut content_len = 0usize;
    let mut byte = [0u8; 1];
    loop {
        let mut line = Vec::new();
        loop {
            if r.read(&mut byte).ok()? == 0 {
                return None;
            }
            if byte[0] == b'\n' {
                break;
            }
            if byte[0] != b'\r' {
                line.push(byte[0]);
            }
        }
        if line.is_empty() {
            break;
        }
        let s = String::from_utf8_lossy(&line);
        if let Some(v) = s.strip_prefix("Content-Length:") {
            content_len = v.trim().parse().ok()?;
        }
    }
    let mut buf = vec![0u8; content_len];
    r.read_exact(&mut buf).ok()?;
    serde_json::from_slice(&buf).ok()
}

/// O `id` de um PEDIDO do servidor ao cliente (tem `method` e `id`). O id pode ser número OU
/// texto: o jdtls (lsp4j) envia-o como texto (`"id": "13"`). Só se aceitava número, por isso
/// nenhum pedido do jdtls era respondido — e o `workspace/configuration` que ele faz durante
/// um code action deixava-o à espera para sempre (bloqueando os pedidos seguintes).
pub(super) fn server_request_id(msg: &Value) -> Option<Value> {
    let id = msg.get("id")?;
    (msg.get("method").is_some_and(Value::is_string)
        && (id.is_i64() || id.is_u64() || id.is_string()))
    .then(|| id.clone())
}

pub(super) fn dispatch(
    session: &Arc<Mutex<Session>>,
    emit: &Emit,
    root: &str,
    label: &str,
    msg: Value,
) {
    if let Some(id) = server_request_id(&msg) {
        let method = msg["method"].as_str().unwrap_or_default();
        {
            let result = if method == "workspace/configuration" {
                // the server's settings (an override's `settings`), section by section
                let settings = session
                    .lock()
                    .map(|g| g.settings.clone())
                    .unwrap_or(Value::Null);
                configuration_reply(&settings, &msg["params"])
            } else if method == "workspace/applyEdit" {
                // Um comando executado no servidor (code action) quer mudar ficheiros: a UI
                // (features/lsp) aplica a WorkspaceEdit pelo mesmo caminho do rename.
                emit(
                    "lsp://apply-edit",
                    json!({
                        "root": root,
                        "server": label,
                        "label": msg["params"]["label"],
                        "edit": msg["params"]["edit"],
                    }),
                );
                json!({ "applied": true })
            } else {
                Value::Null
            };
            let reply = json!({ "jsonrpc": "2.0", "id": id, "result": result });
            if let Ok(mut g) = session.lock() {
                if let Some(si) = g.stdin.as_mut() {
                    let _ = write_msg(si, &reply);
                }
            }
        }
    } else if let Some(rid) = msg.get("id").and_then(Value::as_i64) {
        // resposta a um pedido nosso (os nossos ids são números)
        if let Ok(mut g) = session.lock() {
            if let Some(tx) = g.pending.remove(&rid) {
                let _ = tx.send(msg.get("result").cloned().unwrap_or(Value::Null));
            }
        }
    } else if let Some(method) = msg.get("method").and_then(Value::as_str) {
        if method == "textDocument/publishDiagnostics" {
            cache_diagnostics(msg.get("params").unwrap_or(&Value::Null));
            emit(
                "lsp://diagnostics",
                msg.get("params").cloned().unwrap_or(Value::Null),
            );
        } else if method == "$/progress" {
            let token = msg["params"]["token"].as_str().unwrap_or("").to_string();
            let v = &msg["params"]["value"];
            let kind = v["kind"].as_str().unwrap_or("");
            let title = v["title"].as_str().unwrap_or("");
            // Surface the server's own indexing progress so the UI can show it (with the
            // server's label, so the pill reads "gopls · …" for Go, "rust-analyzer · …" etc.).
            emit(
                "lsp://status",
                json!({
                    "root": root,
                    "server": label,
                    "kind": kind,
                    "title": title,
                    "message": v["message"].as_str().unwrap_or(""),
                    "percentage": v["percentage"].as_u64(),
                }),
            );
            // The session is READY only when the SYMBOL INDEX is built, NOT on the first
            // `end`: earlier phases (ra's Fetching/CrateGraph/Roots-Scanned, …) finish while
            // find-references / rename still see a partial project — exactly what broke on a
            // fresh open. We match a MEASURED per-server signal (`ready_signal`) against the
            // token OR the work's begin-title (the `end` event carries neither title nor the
            // readable token for gopls), so we remember begin-titles by token to look up here.
            if let Ok(mut g) = session.lock() {
                match kind {
                    "begin" if !title.is_empty() => {
                        g.progress_titles.insert(token.clone(), title.to_string());
                    }
                    "end" => {
                        let begin_title = g.progress_titles.remove(&token).unwrap_or_default();
                        let hay = format!("{} {}", token, begin_title).to_ascii_lowercase();
                        if !g.ready_signal.is_empty() && hay.contains(g.ready_signal.as_str()) {
                            g.ready = true;
                        }
                    }
                    _ => {}
                }
            }
        } else if method == "window/logMessage" {
            // errors, warnings and info go to the server's log (the «Language servers» output)
            lifecycle::log_message(session, &msg["params"]);
        }
    }
}

pub(super) fn session_request(
    session: &Arc<Mutex<Session>>,
    method: &str,
    params: Value,
) -> Result<Value, String> {
    session_request_within(session, method, params, Duration::from_secs(30))
}

pub(super) fn session_request_within(
    session: &Arc<Mutex<Session>>,
    method: &str,
    params: Value,
    timeout: Duration,
) -> Result<Value, String> {
    let (tx, rx) = channel();
    {
        let mut g = session.lock().map_err(|_| "lsp lock")?;
        if g.stopping {
            return Err(format!("{} was stopped", g.label));
        }
        g.last_used = Instant::now();
        g.next_id += 1;
        let id = g.next_id;
        g.pending.insert(id, tx);
        let msg = json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
        let si = g.stdin.as_mut().ok_or("lsp not started")?;
        write_msg(si, &msg).map_err(|e| e.to_string())?;
    }
    rx.recv_timeout(timeout)
        .map_err(|_| format!("lsp timeout: {method}"))
}

pub(super) fn session_notify(
    session: &Arc<Mutex<Session>>,
    method: &str,
    params: Value,
) -> Result<(), String> {
    let mut g = session.lock().map_err(|_| "lsp lock")?;
    if g.stopping {
        return Err(format!("{} was stopped", g.label));
    }
    g.last_used = Instant::now();
    let msg = json!({ "jsonrpc": "2.0", "method": method, "params": params });
    let si = g.stdin.as_mut().ok_or("lsp not started")?;
    write_msg(si, &msg).map_err(|e| e.to_string())
}
