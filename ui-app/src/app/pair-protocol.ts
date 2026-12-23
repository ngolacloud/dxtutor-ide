/* ═════════ dxtutor IDE — the PairCode protocol: what each message carries (ADR-0011 C3f) ═════════
   Every message comes from the OTHER machine over the encrypted channel: it is read as data and checked here, at the
   door, before `pair.ts` acts on it. A message that is not one of these shapes (a field of the wrong type, a file
   whose content is not text, a frame that is not an image) is dropped whole — never half applied. The rules about
   WHO may send what (only the host sends a snapshot, only the driving guest a command…) and which paths are safe
   stay in `pair.ts`, where the session state is. Pure: no DOM, no window. */

export type Role = "host" | "guest";

/** Where the driver is: the file, the scroll and the caret (`who` = whose view it is). */
export interface PeerView {
  path: string | null;
  top: number;
  line: number;
  col: number;
  tab?: string | null;
  kind?: string | null;
  who?: Role;
}

/** The WebRTC signalling, only the fields the browser API reads. */
export interface PeerSdp {
  type: RTCSdpType;
  sdp?: string;
}
export interface PeerCandidate {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export type PeerMsg =
  | { t: "hello"; name?: string; rtc: boolean }
  | { t: "vf"; d: string }
  | { t: "af"; d: string }
  | { t: "snap"; name: string; branch?: string; files: Record<string, string>; orig: Record<string, string | null>; driver?: Role; view?: PeerView }
  | { t: "files"; set: Record<string, string>; del: string[] }
  | { t: "tabs"; tabs: string[] }
  | ({ t: "view" } & PeerView)
  | { t: "ctl-req"; from?: Role; name?: string }
  | { t: "ctl"; driver: Role }
  | { t: "ctl-deny" }
  | { t: "term"; text: string; err: boolean }
  | { t: "termclear" }
  | { t: "cmd"; line: string }
  | { t: "rtc-ready" }
  | { t: "rtc"; sdp?: PeerSdp; cand?: PeerCandidate }
  | { t: "av"; mic: boolean; cam: boolean }
  | { t: "bye" }
  | { t: "codev"; e: unknown }
  | PokerMsg;

/** Planning poker (ADR-0018 G5b): the host opens a vote on an issue, each one says «I have voted», and a value is only
 *  sent once both have. */
export type PokerMsg =
  | { t: "poker"; k: "open"; id: string; key: string; title: string; description: string; criteria: string[] }
  | { t: "poker"; k: "voted"; id: string }
  | { t: "poker"; k: "value"; id: string; v: string }
  | { t: "poker"; k: "close"; id: string; points?: number };

export type PeerMsgOf<T extends PeerMsg["t"]> = Extract<PeerMsg, { t: T }>;

/** A peer's name is shown in toasts and the call dock: one line, at most this long. */
export const MAX_NAME = 120;
/** A relay video frame (`data:image/…;base64,…`) and a relay audio chunk are at most this long. */
export const MAX_FRAME = 4_000_000;
export const MAX_AUDIO = 1_000_000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isRole = (v: unknown): v is Role => v === "host" || v === "guest";
const optStr = (v: unknown): v is string | undefined => v === undefined || isStr(v);
const optStrOrNull = (v: unknown): v is string | null | undefined => v === undefined || v === null || isStr(v);

/** A relay video frame: only a base64 data URL of a JPEG, PNG or WebP image (the value goes to `<img src>`). */
export const isFrame = (d: unknown): d is string =>
  isStr(d) && d.length < MAX_FRAME && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(d);
const isAudio = (d: unknown): d is string => isStr(d) && d.length < MAX_AUDIO && /^[A-Za-z0-9+/=]*$/.test(d);

/** `JSON.parse` keeps a `"__proto__"` key as an own field; copied into a plain object it would hit the prototype
 *  setter and vanish, so a record with one is not a message (no file of the workspace has that name). */
const PROTO_KEY = "__proto__";

/** A record whose every value is text (the files of a snapshot or a sync); anything else is not one. */
function texts(v: unknown): Record<string, string> | null {
  if (!isObj(v)) return null;
  const out: Record<string, string> = {};
  for (const [k, c] of Object.entries(v)) {
    if (!isStr(c) || k === PROTO_KEY) return null;
    out[k] = c;
  }
  return out;
}

function view(v: unknown): PeerView | null {
  if (!isObj(v)) return null;
  const { path, top, line, col, tab, kind, who } = v;
  if (!(path === null || isStr(path)) || !isNum(top) || !isNum(line) || !isNum(col)) return null;
  if (!optStrOrNull(tab) || !optStrOrNull(kind) || !(who === undefined || isRole(who))) return null;
  const out: PeerView = { path, top, line, col };
  if (tab !== undefined) out.tab = tab;
  if (kind !== undefined) out.kind = kind;
  if (who !== undefined) out.who = who;
  return out;
}

const SDP_TYPES: readonly string[] = ["offer", "answer", "pranswer", "rollback"];
function sdp(v: unknown): PeerSdp | null {
  if (!isObj(v) || !isStr(v.type) || !SDP_TYPES.includes(v.type) || !optStr(v.sdp)) return null;
  return v.sdp === undefined ? { type: v.type as RTCSdpType } : { type: v.type as RTCSdpType, sdp: v.sdp };
}
function candidate(v: unknown): PeerCandidate | null {
  if (!isObj(v)) return null;
  const { candidate: c, sdpMid, sdpMLineIndex, usernameFragment } = v;
  if (!optStr(c) || !optStrOrNull(sdpMid) || !optStrOrNull(usernameFragment)) return null;
  if (!(sdpMLineIndex === undefined || sdpMLineIndex === null || (isNum(sdpMLineIndex) && Number.isInteger(sdpMLineIndex) && sdpMLineIndex >= 0))) return null;
  const out: PeerCandidate = {};
  if (c !== undefined) out.candidate = c;
  if (sdpMid !== undefined) out.sdpMid = sdpMid;
  if (sdpMLineIndex !== undefined) out.sdpMLineIndex = sdpMLineIndex;
  if (usernameFragment !== undefined) out.usernameFragment = usernameFragment;
  return out;
}

/** A name to show: one line, cut to `MAX_NAME`; empty or not text = none. */
function name(v: unknown): string | undefined {
  if (!isStr(v)) return undefined;
  const n = v.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
  return n || undefined;
}

/** The texts of a vote are shown in a dialog: bounded, so a peer cannot fill the page. */
const MAX_TEXT = 4_000;
const MAX_ITEMS = 50;
const short = (v: unknown, max: number): v is string => isStr(v) && v.length <= max;

function poker(m: Obj): PokerMsg | null {
  const { id } = m;
  if (!short(id, 64) || !id) return null;
  switch (m.k) {
    case "open": {
      const { key, title, description, criteria } = m;
      if (!short(key, 64) || !short(title, MAX_TEXT) || !short(description, MAX_TEXT)) return null;
      if (!Array.isArray(criteria) || criteria.length > MAX_ITEMS || !criteria.every((c): c is string => short(c, MAX_TEXT))) return null;
      return { t: "poker", k: "open", id, key, title, description, criteria };
    }
    case "voted":
      return { t: "poker", k: "voted", id };
    case "value":
      return isStr(m.v) && /^(\d{1,2}|\?)$/.test(m.v) ? { t: "poker", k: "value", id, v: m.v } : null;
    case "close":
      if (m.points === undefined) return { t: "poker", k: "close", id };
      return isNum(m.points) && Number.isInteger(m.points) && m.points >= 0 && m.points <= 99 ? { t: "poker", k: "close", id, points: m.points } : null;
    default:
      return null;
  }
}

/** The message a peer sent, or `null` when the text is not one of the protocol's messages. */
export function parsePeerMsg(raw: string): PeerMsg | null {
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(m) || !isStr(m.t)) return null;
  switch (m.t) {
    case "hello": {
      const n = name(m.name);
      return n === undefined ? { t: "hello", rtc: m.rtc === true } : { t: "hello", name: n, rtc: m.rtc === true };
    }
    case "vf":
      return isFrame(m.d) ? { t: "vf", d: m.d } : null;
    case "af":
      return isAudio(m.d) ? { t: "af", d: m.d } : null;
    case "snap": {
      const files = texts(m.files);
      if (!files || !isStr(m.name) || !optStr(m.branch) || !(m.driver === undefined || isRole(m.driver))) return null;
      const orig: Record<string, string | null> = {};
      if (m.orig !== undefined) {
        if (!isObj(m.orig)) return null;
        for (const [k, o] of Object.entries(m.orig)) {
          if (!(o === null || isStr(o)) || k === PROTO_KEY) return null;
          orig[k] = o;
        }
      }
      const v = m.view === undefined || m.view === null ? undefined : view(m.view);
      if (v === null) return null;
      const out: PeerMsgOf<"snap"> = { t: "snap", name: m.name, files, orig };
      if (m.branch !== undefined) out.branch = m.branch;
      if (m.driver !== undefined) out.driver = m.driver;
      if (v) out.view = v;
      return out;
    }
    case "files": {
      const set = m.set === undefined ? {} : texts(m.set);
      const del = m.del === undefined ? [] : m.del;
      if (!set || !Array.isArray(del) || !del.every(isStr)) return null;
      return { t: "files", set, del };
    }
    case "tabs":
      return Array.isArray(m.tabs) ? { t: "tabs", tabs: m.tabs.filter(isStr) } : null;
    case "view": {
      const v = view(m);
      return v ? { t: "view", ...v } : null;
    }
    case "ctl-req": {
      if (!(m.from === undefined || isRole(m.from))) return null;
      const out: PeerMsgOf<"ctl-req"> = { t: "ctl-req" };
      if (m.from !== undefined) out.from = m.from;
      const n = name(m.name);
      if (n !== undefined) out.name = n;
      return out;
    }
    case "ctl":
      return isRole(m.driver) ? { t: "ctl", driver: m.driver } : null;
    case "term":
      return isStr(m.text) ? { t: "term", text: m.text, err: m.err === true } : null;
    case "cmd":
      return isStr(m.line) ? { t: "cmd", line: m.line } : null;
    case "rtc": {
      const s = m.sdp === undefined || m.sdp === null ? undefined : sdp(m.sdp);
      const c = m.cand === undefined || m.cand === null ? undefined : candidate(m.cand);
      if (s === null || c === null || (!s && !c)) return null;
      const out: PeerMsgOf<"rtc"> = { t: "rtc" };
      if (s) out.sdp = s;
      if (c) out.cand = c;
      return out;
    }
    case "av":
      return typeof m.mic === "boolean" && typeof m.cam === "boolean" ? { t: "av", mic: m.mic, cam: m.cam } : null;
    case "codev":
      return { t: "codev", e: m.e };
    case "poker":
      return poker(m);
    case "ctl-deny":
    case "termclear":
    case "rtc-ready":
    case "bye":
      return { t: m.t };
    default:
      return null;
  }
}
