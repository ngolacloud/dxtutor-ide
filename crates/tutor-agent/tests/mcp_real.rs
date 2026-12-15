//! The MCP client against a real third-party server: the reference `server-everything` of the Model Context
//! Protocol project (prompts, resources and elicitation), not one of ours. Only on request — it needs the server
//! installed:
//!
//! ```sh
//! npm i @modelcontextprotocol/server-everything   # in a folder of its own
//! DXTUTOR_REAL_MCP_EVERYTHING=<that folder>/node_modules/.bin/mcp-server-everything \
//!   cargo test -p tutor-agent --test mcp_real -- --ignored --nocapture
//! ```

use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};
use tutor_agent::mcp::catalog::{attach_resources, expand_prompt, listing, Clients};
use tutor_agent::mcp::elicit::{Answer, Elicitor, Kind, Request};
use tutor_agent::mcp::{McpClient, ServerConfig};

fn server() -> Option<ServerConfig> {
    let bin = std::env::var("DXTUTOR_REAL_MCP_EVERYTHING").ok()?;
    Some(ServerConfig {
        command: bin,
        args: vec!["stdio".into()],
        ..Default::default()
    })
}

/// An answer for every field the server asks: its default, or a value of its kind.
fn answer(req: &Request) -> Map<String, Value> {
    let mut m = Map::new();
    for f in &req.fields {
        let v = match (&f.default, &f.kind) {
            (Some(d), _) => d.clone(),
            (None, Kind::Text { format, .. }) => match format.as_deref() {
                Some("email") => json!("person@example.org"),
                Some("uri") => json!("https://example.org"),
                Some("date") => json!("2026-12-14"),
                Some("date-time") => json!("2026-12-14T08:00:00Z"),
                _ => json!("dxtutor"),
            },
            (
                None,
                Kind::Number {
                    integer: true,
                    minimum,
                    ..
                },
            ) => json!(minimum.unwrap_or(1.0) as i64),
            (None, Kind::Number { minimum, .. }) => json!(minimum.unwrap_or(1.0)),
            (None, Kind::Boolean) => json!(true),
            (None, Kind::Choice { options }) => json!(options[0].0),
            (None, Kind::MultiChoice { options, .. }) => json!([options[0].0]),
        };
        m.insert(f.name.clone(), v);
    }
    m
}

#[test]
#[ignore = "needs @modelcontextprotocol/server-everything (DXTUTOR_REAL_MCP_EVERYTHING)"]
fn prompts_resources_and_elicitation_with_a_real_server() {
    let Some(cfg) = server() else {
        eprintln!("DXTUTOR_REAL_MCP_EVERYTHING is not set");
        return;
    };
    let dir = tempfile::tempdir().unwrap();
    let asked: Arc<Mutex<Vec<Request>>> = Arc::default();
    let seen = asked.clone();
    let el: Elicitor = Arc::new(move |r: &Request| {
        seen.lock().unwrap().push(r.clone());
        Answer::Accept(answer(r))
    });
    let mut c =
        McpClient::connect_full("everything", &cfg, dir.path(), None, None, Some(el)).unwrap();

    // prompts
    assert!(
        c.has_prompts() && c.has_resources(),
        "the server announces prompts and resources"
    );
    let prompts = c.list_prompts().unwrap();
    let names: Vec<_> = prompts.iter().map(|p| p.name.as_str()).collect();
    eprintln!("prompts: {names:?}");
    assert!(names.contains(&"simple-prompt") && names.contains(&"args-prompt"));
    let simple = c.get_prompt("simple-prompt", &BTreeMap::new()).unwrap();
    assert!(!simple.trim().is_empty());
    let args_def = prompts.iter().find(|p| p.name == "args-prompt").unwrap();
    eprintln!("args-prompt arguments: {:?}", args_def.arguments);

    // resources
    let resources = c.list_resources().unwrap();
    eprintln!(
        "{} resources, e.g. {:?}",
        resources.len(),
        resources.first().map(|r| &r.uri)
    );
    assert!(!resources.is_empty());
    let first = resources[0].uri.clone();
    let text = c.read_resource(&first).unwrap();
    assert!(!text.trim().is_empty(), "the resource {first} has text");

    // elicitation: the server asks in the middle of a call; the person's answer goes back to it
    let tools: Vec<String> = c
        .list_tools()
        .unwrap()
        .into_iter()
        .map(|t| t.tool)
        .collect();
    assert!(
        tools.iter().any(|t| t == "trigger-elicitation-request"),
        "{tools:?}"
    );
    let (out, is_error) = c.call("trigger-elicitation-request", &json!({})).unwrap();
    eprintln!(
        "elicitation result: {}",
        out.chars().take(400).collect::<String>()
    );
    assert!(!is_error, "{out}");
    let asked_now = asked.lock().unwrap().clone();
    assert_eq!(asked_now.len(), 1, "the person was asked once");
    assert!(
        !asked_now[0].fields.is_empty(),
        "the form has fields: {:?}",
        asked_now[0]
    );
    assert!(
        out.to_lowercase().contains("accept"),
        "the server saw the answer: {out}"
    );

    // several questions in one call, each answered in turn
    let (out, is_error) = c
        .call("trigger-multi-step-elicitation", &json!({}))
        .unwrap();
    eprintln!(
        "multi-step result: {}",
        out.chars().take(300).collect::<String>()
    );
    assert!(!is_error, "{out}");
    assert!(
        asked.lock().unwrap().len() > 2,
        "more than one question in the second call"
    );

    // the person's side: `/mcp__everything__simple-prompt`, `@mcp:everything:<uri>` and `/mcp`
    let clients: Clients = BTreeMap::from([("everything".to_string(), Arc::new(Mutex::new(c)))]);
    let expanded = expand_prompt(&clients, "/mcp__everything__simple-prompt")
        .unwrap()
        .unwrap();
    assert!(expanded.contains(simple.trim()), "{expanded}");
    let (with, problems) = attach_resources(&clients, &format!("lê @mcp:everything:{first}"));
    assert!(problems.is_empty(), "{problems:?}");
    assert!(with.contains("<mcp-resource") && with.contains(text.lines().next().unwrap_or("")));
    let list = listing(&clients);
    assert!(
        list.contains("simple-prompt") && list.contains(&first),
        "{list}"
    );
}
