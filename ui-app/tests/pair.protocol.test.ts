import { describe, expect, it } from "vitest";
import { MAX_NAME, parsePeerMsg } from "../src/app/pair-protocol";

/* ADR-0011 C3f — the PairCode protocol: what the other machine sends is data, checked at the door. Each message the
   IDE sends is accepted as it is; a message of the wrong shape is dropped whole. */
const p = (m: unknown) => parsePeerMsg(JSON.stringify(m));

describe("the messages the IDE sends are accepted as they are", () => {
  it.each([
    [{ t: "hello", name: "Ana", rtc: true }],
    [{ t: "snap", name: "proj", branch: "main", files: { "/p/a.rs": "a" }, orig: { "/p/a.rs": null }, driver: "host", view: { path: "/p/a.rs", top: 0, line: 1, col: 0, tab: "/p/a.rs", kind: "file" } }],
    [{ t: "files", set: { "/p/a.rs": "b" }, del: ["/p/c.rs"] }],
    [{ t: "tabs", tabs: ["/p/a.rs"] }],
    [{ t: "view", who: "guest", path: null, top: 0, line: 0, col: 0, tab: null, kind: null }],
    [{ t: "ctl-req", from: "guest", name: "Ana" }],
    [{ t: "ctl", driver: "guest" }],
    [{ t: "ctl-deny" }],
    [{ t: "term", text: "$ ls", err: false }],
    [{ t: "termclear" }],
    [{ t: "cmd", line: "ls -la" }],
    [{ t: "rtc-ready" }],
    [{ t: "rtc", sdp: { type: "offer", sdp: "v=0" } }],
    [{ t: "rtc", cand: { candidate: "candidate:1 1 udp 1 10.0.0.1 9 typ host", sdpMid: "0", sdpMLineIndex: 0, usernameFragment: null } }],
    [{ t: "av", mic: true, cam: false }],
    [{ t: "vf", d: "data:image/jpeg;base64,/9j/4AAQ" }],
    [{ t: "af", d: "AAEC" }],
    [{ t: "bye" }],
    [{ t: "codev", e: { kind: "hunk_chunk", hunk: "c:1", text: "x" } }],
    [{ t: "poker", k: "open", id: "r1", key: "P-1", title: "Login", description: "", criteria: ["a"] }],
    [{ t: "poker", k: "voted", id: "r1" }],
    [{ t: "poker", k: "value", id: "r1", v: "?" }],
    [{ t: "poker", k: "close", id: "r1", points: 5 }],
    [{ t: "poker", k: "close", id: "r1" }],
  ])("%j", (m) => {
    expect(p(m)).toEqual(m);
  });

  it("a snapshot without a view (or a null one) and a sync without a deletion list", () => {
    expect(p({ t: "snap", name: "proj", files: {}, orig: {}, view: null })).toEqual({ t: "snap", name: "proj", files: {}, orig: {} });
    expect(p({ t: "files", set: { a: "b" } })).toEqual({ t: "files", set: { a: "b" }, del: [] });
  });
});

describe("anything else is dropped whole", () => {
  it.each([
    ["not JSON", "{"],
    ["not an object", "[1]"],
    ["no type", "{}"],
    ["an unknown type", '{"t":"exec","line":"rm -rf ~"}'],
  ])("%s", (_why, raw) => {
    expect(parsePeerMsg(raw)).toBeNull();
  });

  it.each([
    ["a file whose content is not text", { t: "files", set: { a: "x", b: { evil: 1 } }, del: [] }],
    ["a deletion that is not a path", { t: "files", set: {}, del: [1] }],
    ["a snapshot file that is not text", { t: "snap", name: "p", files: { a: 1 }, orig: {} }],
    ["a snapshot original that is not text", { t: "snap", name: "p", files: {}, orig: { a: 1 } }],
    ["a snapshot with a broken view", { t: "snap", name: "p", files: {}, orig: {}, view: { path: 1 } }],
    ["a snapshot without a name", { t: "snap", files: {}, orig: {} }],
    ["a driver that is no one", { t: "ctl", driver: "root" }],
    ["a command that is not text", { t: "cmd", line: ["rm"] }],
    ["a terminal line that is not text", { t: "term", text: 1 }],
    ["a frame that is not an image data URL", { t: "vf", d: "javascript:alert(1)" }],
    ["an SVG frame", { t: "vf", d: "data:image/svg+xml;base64,PHN2Zz4=" }],
    ["audio that is not base64", { t: "af", d: "<script>" }],
    ["a view with a caret that is not a number", { t: "view", path: "a", top: 0, line: "1", col: 0 }],
    ["a view of someone else", { t: "view", path: "a", top: 0, line: 1, col: 0, who: "root" }],
    ["an SDP of an unknown type", { t: "rtc", sdp: { type: "evil" } }],
    ["a signal with nothing in it", { t: "rtc" }],
    ["a microphone state that is not a boolean", { t: "av", mic: "yes", cam: false }],
    ["a control request from no one", { t: "ctl-req", from: "admin" }],
  ])("%s", (_why, m) => {
    expect(p(m)).toBeNull();
  });
});

describe("a key that would reach the prototype", () => {
  it("drops a sync or a snapshot that names __proto__", () => {
    expect(parsePeerMsg('{"t":"files","set":{"__proto__":"x"},"del":[]}')).toBeNull();
    expect(parsePeerMsg('{"t":"snap","name":"p","files":{"__proto__":"x"},"orig":{}}')).toBeNull();
    expect(parsePeerMsg('{"t":"snap","name":"p","files":{},"orig":{"__proto__":null}}')).toBeNull();
  });
});

describe("what is kept is only what the protocol reads", () => {
  it("a name is one line and has a limit; the extra fields of a message are not kept", () => {
    const long = p({ t: "hello", name: "A\nna  " + "x".repeat(500), rtc: "yes", extra: { __proto__: 1 } });
    expect(long).toEqual({ t: "hello", name: ("A na " + "x".repeat(500)).slice(0, MAX_NAME), rtc: false });
    expect(p({ t: "hello", name: "   " })).toEqual({ t: "hello", rtc: false });
    expect(p({ t: "rtc", sdp: { type: "answer", sdp: "v=0", evil: "x" } })).toEqual({ t: "rtc", sdp: { type: "answer", sdp: "v=0" } });
  });

  it("tabs keep only the paths", () => {
    expect(p({ t: "tabs", tabs: ["a", 1, null, "b"] })).toEqual({ t: "tabs", tabs: ["a", "b"] });
  });
});

describe("a vote of the planning poker", () => {
  it.each([
    [{ k: "voted" }], [{ k: "voted", id: "" }], [{ k: "x", id: "r" }], [{ k: "value", id: "r", v: "<b>" }], [{ k: "value", id: "r", v: 5 }], [{ k: "value", id: "r", v: "100" }],
    [{ k: "close", id: "r", points: -1 }], [{ k: "close", id: "r", points: 1.5 }],
    [{ k: "open", id: "r", key: "P-1", title: "t", description: "d" }], [{ k: "open", id: "r", key: "P-1", title: "t", description: "x".repeat(5000), criteria: [] }],
    [{ k: "open", id: "r", key: "P-1", title: "t", description: "", criteria: [1] }], [{ k: "open", id: "r", key: "P-1", title: "t", description: "", criteria: Array(51).fill("c") }],
  ])("%j is dropped", (m) => {
    expect(p({ t: "poker", ...m })).toBeNull();
  });
});
