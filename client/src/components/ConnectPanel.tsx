import { useEffect, useRef, useState } from "react";
import { Activity, AlertTriangle, Check, Copy, Eye, EyeOff, KeyRound, LoaderCircle, ShieldCheck } from "lucide-react";
import { api, ApiError, type McpToken, type McpVerifyResult } from "../api";
import { chip, Notice, primaryButton, quietButton } from "./ui";

const KINDS = {
  reads: ["Read-only", "bg-steel text-soft"],
  cart: ["Cart write", "bg-leaf-pale text-leaf"],
  summary: ["Preview", "bg-blue-50 text-blue-800"],
  yes: ["Requires yes", "bg-obsidian text-white"],
  order: ["Order write", "bg-leaf-pale text-leaf"],
} as const;

/** The eight tools of the server, in the order that people use them. */
const TOOLS: Array<[name: string, does: string, kind: keyof typeof KINDS]> = [
  ["search_restaurants", "Finds restaurants and dishes that fit your diet, allergies, price and time", "reads"],
  ["get_menu", "Reads one menu, without the dishes that do not fit you", "reads"],
  ["add_to_cart", "Puts a dish in your cart, or changes how many", "cart"],
  ["view_cart", "Shows your cart and its total", "reads"],
  ["preview_order", "Checks everything and shows the summary you say yes to", "summary"],
  ["place_order", "Orders, and only after your yes", "yes"],
  ["track_order", "Tells you where your order is", "reads"],
  ["cancel_order", "Cancels an order while that is still possible", "order"],
];

const EXPECTED_TOOLS = TOOLS.map(([name]) => name);
const PLACEHOLDER_TOKEN = "<YOUR_TOKEN>";
const CLIENTS = ["Claude Desktop", "Cursor", "Custom"] as const;
const EXPIRY_OPTIONS = [1, 7, 30] as const;

function copyLabelFor(client: (typeof CLIENTS)[number], withRealToken: boolean) {
  const base = client === "Custom" ? "Copy setup details" : `Copy ${client} config`;
  return withRealToken ? `${base} (with token)` : base;
}

function legacyCopy(text: string): boolean {
  const previous = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement("textarea"), { value: text });
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    previous?.focus({ preventScroll: true });
  }
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy synchronous copy for restricted contexts.
  }
  return legacyCopy(text);
}

function setupFor(client: (typeof CLIENTS)[number], url: string, token: string) {
  const header = `Bearer ${token}`;
  if (client === "Cursor") return JSON.stringify({ mcpServers: { "twiggy-genie": { url, headers: { Authorization: header } } } }, null, 2);
  if (client === "Claude Desktop") {
    const args = ["-y", "mcp-remote", url, "--header", `Authorization: ${header}`];
    return JSON.stringify({ mcpServers: { "twiggy-genie": { command: "npx", args } } }, null, 2);
  }
  return `Address:   ${url}\nTransport: Streamable HTTP\nHeader:    Authorization: ${header}`;
}

const WHERE: Record<(typeof CLIENTS)[number], string> = {
  "Claude Desktop": "Open Settings, then Developer, then Edit Config. Paste this, save the file, and restart Claude Desktop. It needs Node.js.",
  Cursor: "Paste this into the file ~/.cursor/mcp.json and restart Cursor.",
  Custom: "Use these details in any assistant that supports MCP over Streamable HTTP.",
};

/** Only what really happened. Update a line here only after a real try. */
const TRIED: Record<(typeof CLIENTS)[number], string> = {
  "Claude Desktop": "Tested: a complete order was placed from Claude Desktop on 23 December 2026.",
  Cursor: "Not tested yet: this follows the format in Cursor's documentation, but nobody has ordered from Cursor.",
  Custom: "Tested with the official Python MCP client. Other assistants have not been tried.",
};

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Lightweight JSON syntax tinting (zero external highlighter deps, safe React spans). */
function JsonHighlight({ code }: { code: string }) {
  return (
    <>
      {code.split("\n").map((line, i) => {
        const keyVal = line.match(/^(\s*)("[^"]+")(\s*:\s*)(.*)$/);
        if (!keyVal) {
          const strOnly = line.match(/^(\s*)("[^"]+")(,?)$/);
          if (strOnly) {
            return (
              <div key={i}>
                {strOnly[1]}
                <span className="text-amber-300">{strOnly[2]}</span>
                {strOnly[3]}
              </div>
            );
          }
          return <div key={i} className="text-stone-300">{line}</div>;
        }
        const [, indent, key, colon, rest] = keyVal;
        const isString = /^"/.test(rest ?? "");
        return (
          <div key={i}>
            {indent}
            <span className="text-sky-300">{key}</span>
            <span className="text-stone-400">{colon}</span>
            <span className={isString ? "text-emerald-300" : "text-stone-200"}>{rest}</span>
          </div>
        );
      })}
    </>
  );
}

export function ConnectPanel() {
  const [client, setClient] = useState<(typeof CLIENTS)[number]>("Claude Desktop");
  const [days, setDays] = useState<(typeof EXPIRY_OPTIONS)[number]>(7);
  const [token, setToken] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [urlCopied, setUrlCopied] = useState<"idle" | "copied" | "failed">("idle");
  const [configCopied, setConfigCopied] = useState<"idle" | "copied" | "failed">("idle");
  const [urlNotice, setUrlNotice] = useState("");
  const [configNotice, setConfigNotice] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verification, setVerification] = useState<McpVerifyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tokens, setTokens] = useState<McpToken[]>([]);
  const urlTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const configTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAnnounced = useRef("");

  useEffect(() => {
    api.listMcpTokens().then((r) => setTokens(r.tokens), () => {});
  }, [token]);

  useEffect(() => {
    return () => {
      if (urlTimer.current) clearTimeout(urlTimer.current);
      if (configTimer.current) clearTimeout(configTimer.current);
    };
  }, []);

  async function cancelToken(id: string) {
    setError(null);
    try {
      setTokens((await api.cancelMcpToken(id)).tokens);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The token was not cancelled. Try again.");
    }
  }

  const url = `${window.location.origin}/mcp`;
  const useRealToken = Boolean(token && visible);
  const shownToken = useRealToken ? token! : PLACEHOLDER_TOKEN;

  function announceCopy(target: "url" | "config", ok: boolean) {
    const base = ok ? "Copied" : "Copy failed";
    const message = base === lastAnnounced.current ? `${base}\u00A0` : base;
    lastAnnounced.current = message;
    if (target === "url") {
      if (urlTimer.current) clearTimeout(urlTimer.current);
      setUrlCopied(ok ? "copied" : "failed");
      setUrlNotice(message);
      urlTimer.current = setTimeout(() => {
        setUrlCopied("idle");
        setUrlNotice("");
      }, 2500);
    } else {
      if (configTimer.current) clearTimeout(configTimer.current);
      setConfigCopied(ok ? "copied" : "failed");
      setConfigNotice(message);
      configTimer.current = setTimeout(() => {
        setConfigCopied("idle");
        setConfigNotice("");
      }, 2500);
    }
  }

  async function createToken() {
    setError(null);
    try {
      setToken((await api.createMcpToken("Web app MCP token", days)).token);
      setVisible(false);
      setConfigCopied("idle");
      setConfigNotice("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The token was not created. Try again.");
    }
  }

  async function copyUrl() {
    setError(null);
    const ok = await writeClipboard(url);
    announceCopy("url", ok);
    if (!ok) setError("Your browser blocked copying. Select the MCP URL and copy it yourself.");
  }

  async function copyConfig() {
    setError(null);
    const ok = await writeClipboard(setupFor(client, url, shownToken));
    announceCopy("config", ok);
    if (!ok) setError("Your browser blocked copying. Select the text and copy it yourself.");
  }

  async function verifyEndpoint() {
    setVerifying(true);
    try {
      setVerification(await api.verifyMcp());
    } catch {
      setVerification({
        ok: false,
        status: 0,
        latency_ms: 0,
        tools: [],
        error: "Could not reach /mcp right now.",
      });
    } finally {
      setVerifying(false);
    }
  }

  const verifiedTools = new Set(verification?.ok ? verification.tools : []);
  const missingTools = verification?.ok ? EXPECTED_TOOLS.filter((t) => !verifiedTools.has(t)) : [];
  const allVerified = Boolean(verification?.ok && missingTools.length === 0 && verification.tools.length === EXPECTED_TOOLS.length);
  const setupCode = setupFor(client, url, shownToken);

  return (
    <section aria-labelledby="connect-title" className="mx-auto max-w-6xl">
      <p className="micro-label text-leaf">Developer Docs · Streamable HTTP MCP</p>
      <h2 id="connect-title" className="sign mt-1.5 max-w-[22ch] text-2xl sm:text-[2.4rem]">
        Order from your own assistant
      </h2>
      <p className="mt-2.5 max-w-[64ch] text-base text-soft">
        Twiggy exposes a stateless MCP server over Streamable HTTP. Claude Desktop, Cursor, and custom agents share the exact same menus, cart, and server-side safety guardrails as Genie.
      </p>

      {/* Vercel × Linear 2-column Bento */}
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)]">
        {/* Left: Obsidian #121110 Terminal Card */}
        <div className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-terminal text-stone-100 shadow-[0_20px_50px_-12px_rgba(20,17,15,0.45)] ring-1 ring-inset ring-white/[0.06]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span aria-hidden="true" className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-red-500/85" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400/85" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/85" />
              </span>
              <span className="micro-label text-stone-300">Live MCP Endpoint</span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[0.68rem] font-semibold text-emerald-300">
              <span aria-hidden="true" className="pulse-live h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Streamable HTTP
            </span>
          </div>

          <div className="space-y-4 p-4 sm:p-5">
            {/* Fix #4: Single-line horizontally scrollable URL — NEVER wraps mid-word on 320px/375px */}
            <div className="flex min-w-0 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5">
              <div
                tabIndex={0}
                aria-label="MCP endpoint URL"
                className="no-bar min-w-0 flex-1 overflow-x-auto rounded"
              >
                <code id="mcp-endpoint-url" className="block whitespace-nowrap font-mono text-xs font-medium text-emerald-300 sm:text-sm">
                  {url}
                </code>
              </div>
              <button
                type="button"
                onClick={() => void copyUrl()}
                className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.08] px-3 text-xs font-semibold text-white hover:bg-white/15"
              >
                {urlCopied === "copied" ? <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-400" /> : <Copy aria-hidden="true" className="h-3.5 w-3.5" />}
                Copy MCP URL
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void verifyEndpoint()}
                disabled={verifying}
                className={primaryButton}
              >
                {verifying ? (
                  <LoaderCircle aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" />
                ) : (
                  <Activity aria-hidden="true" className="h-4 w-4" />
                )}
                {verifying ? "Checking /mcp…" : "Verify /mcp endpoint"}
              </button>
              <span role="status" className={`min-w-0 text-sm font-semibold ${urlCopied === "failed" ? "text-red-300" : "text-emerald-300"}`}>
                {urlNotice}
              </span>
            </div>

            {verification && (
              <div
                role={verification.ok && missingTools.length === 0 ? "status" : "alert"}
                className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                  allVerified
                    ? "border-emerald-400/35 bg-emerald-950/45 text-emerald-100"
                    : "border-red-400/35 bg-red-950/50 text-red-100"
                }`}
              >
                {allVerified ? (
                  <p className="num flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
                    <span className="inline-flex items-center gap-1.5 text-emerald-300">
                      <Check aria-hidden="true" className="h-4 w-4" strokeWidth={3} />
                      /mcp reachable — {verification.tools.length} of {EXPECTED_TOOLS.length} tools verified
                    </span>
                    <span className="font-mono text-xs text-stone-300">HTTP {verification.status} · {verification.latency_ms} ms</span>
                  </p>
                ) : verification.ok ? (
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                    <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-red-300" />
                    Found {verification.tools.length} tools; missing: {missingTools.join(", ")}.
                  </p>
                ) : (
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                    <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-red-300" />
                    {verification.error ?? "Could not verify /mcp endpoint."}
                  </p>
                )}
              </div>
            )}

            {/* Segmented client tabs */}
            <div className="border-t border-white/10 pt-4">
              <div role="group" aria-label="Your assistant" className="inline-flex flex-wrap gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1">
                {CLIENTS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={client === name}
                    onClick={() => {
                      setClient(name);
                      setConfigCopied("idle");
                      setConfigNotice("");
                    }}
                    className={`min-h-9 rounded-lg px-3 text-xs font-semibold sm:text-sm ${
                      client === name
                        ? "bg-white text-obsidian shadow-xs"
                        : "text-stone-300 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {name}
                  </button>
                ))}
              </div>

              <p className="mt-3 text-sm text-stone-200">{WHERE[client]}</p>
              <p className="mt-1 text-xs text-stone-300/90">{TRIED[client]}</p>

              <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-black/40">
                <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2 text-xs font-medium text-stone-300">
                  <span className="font-mono">
                    {client === "Custom" ? "HTTP Streamable Config" : client === "Cursor" ? "~/.cursor/mcp.json" : "claude_desktop_config.json"}
                  </span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-stone-200 uppercase">
                    {client === "Custom" ? "HTTP" : "JSON"}
                  </span>
                </div>
                <pre tabIndex={0} aria-label={`Setup for ${client}`} className="overflow-x-auto p-4 font-mono text-xs leading-relaxed sm:text-sm">
                  {client === "Custom" ? <span className="text-emerald-200">{setupCode}</span> : <JsonHighlight code={setupCode} />}
                </pre>
              </div>

              {token && !visible && (
                <p className="mt-2 text-xs text-stone-300">
                  Token is hidden. Copy uses <code className="text-amber-300">{PLACEHOLDER_TOKEN}</code> unless you click Reveal token.
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyConfig()}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.08] px-3.5 text-sm font-semibold text-white hover:bg-white/15"
                >
                  {configCopied === "copied" ? <Check aria-hidden="true" className="h-4 w-4 text-emerald-400" /> : <Copy aria-hidden="true" className="h-4 w-4" />}
                  {copyLabelFor(client, useRealToken)}
                </button>
                {token && (
                  <button
                    type="button"
                    aria-pressed={visible}
                    onClick={() => setVisible(!visible)}
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/15 bg-transparent px-3.5 text-sm font-semibold text-stone-200 hover:bg-white/10 hover:text-white"
                  >
                    {visible ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
                    {visible ? "Hide token" : "Reveal token"}
                  </button>
                )}
                <span role="status" className={`min-w-0 text-sm font-semibold ${configCopied === "failed" ? "text-red-300" : "text-emerald-300"}`}>
                  {configNotice}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Pure-White Personal Bearer Token Vault */}
        <div className="min-w-0 space-y-5">
          <div className="mnc-card rounded-2xl border border-line bg-white p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-leaf-pale text-leaf">
                <KeyRound aria-hidden="true" className="h-5 w-5" />
              </span>
              <div>
                <p className="micro-label text-muted">Bearer Token Vault</p>
                <h3 className="sign mt-0.5 text-xl text-ink">Create a token</h3>
              </div>
            </div>
            <p className="mt-3 text-sm text-soft">
              It works like a password for your account. Anyone who has it can order as you, so do not share it.
            </p>

            {token ? (
              <p className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-jain-bg px-3.5 py-2.5 text-sm font-semibold text-jain">
                <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={3} />
                Your token is in the setup on the left. It is shown only once, so copy it before you leave this page.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                <div>
                  <p className="mb-1.5 text-sm font-semibold text-ink">How long should it work?</p>
                  <div role="group" aria-label="How long should it work?" className="flex flex-wrap gap-2">
                    {EXPIRY_OPTIONS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={days === option}
                        onClick={() => setDays(option)}
                        className={chip(days === option)}
                      >
                        {option === 1 ? "1 day" : `${option} days`}
                      </button>
                    ))}
                  </div>
                </div>
                <button type="button" onClick={() => void createToken()} className={`${primaryButton} w-full sm:w-auto`}>
                  Create a token
                </button>
              </div>
            )}

            {error && (
              <div className="mt-4">
                <Notice tone="error">{error}</Notice>
              </div>
            )}

            {tokens.length > 0 && (
              <div className="mt-6 border-t border-line pt-5">
                <h4 className="text-sm font-bold text-ink">Your tokens</h4>
                <p className="mt-0.5 text-xs text-soft">Cancel one, and the assistant that has it loses access at once.</p>
                <ul aria-label="Your tokens" className="mt-3 divide-y divide-line rounded-xl border border-line bg-ivory/60 px-3.5">
                  {tokens.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink">Made on {day(t.created_at)}</span>
                        <span className="num text-xs text-soft">
                          {t.last_used_at ? `Last used ${day(t.last_used_at)}` : "Not used yet"}
                          {t.expires_at && ` · expires ${day(t.expires_at)}`}
                        </span>
                      </span>
                      <button
                        type="button"
                        aria-label={`Cancel the token made on ${day(t.created_at)}`}
                        onClick={() => void cancelToken(t.id)}
                        className="min-h-10 shrink-0 rounded-lg border border-chilli/40 bg-white px-3 text-sm font-semibold text-chilli hover:border-chilli hover:bg-red-50"
                      >
                        Cancel
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="mnc-shadow-sm rounded-2xl border border-line bg-white p-5">
            <p className="flex items-center gap-2 text-sm font-bold text-ink">
              <ShieldCheck aria-hidden="true" className="h-4 w-4 text-rating" />
              Try asking your assistant
            </p>
            <p className="mt-2 rounded-xl border border-line bg-ivory px-3.5 py-2.5 text-sm text-ink">
              “Using Twiggy, find me a dosa under ₹300 and show me the order summary.”
            </p>
            <p className="mt-2 text-xs text-soft">
              Nothing is ordered until you say yes, and the order shows up here too.
            </p>
          </div>

          <div className="mnc-shadow-sm rounded-2xl border border-line bg-white p-5">
            <p className="micro-label text-muted">Enforced in Server Code</p>
            <ul className="mt-3 space-y-2.5 text-sm text-ink">
              {[
                "Per-user bearer token isolation on every tool call",
                "Diet & allergen filtering before dishes ever reach the AI",
                "Unexpired confirmation_id required before place_order",
                "Two confirmations required above ₹2,000 or usual budget",
              ].map((rule) => (
                <li key={rule} className="flex items-start gap-2.5">
                  <span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-jain-bg text-jain">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                  <span className="leading-snug">{rule}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* 8 of 8 MCP Tools Live 2×4 Bento Matrix */}
      <div className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="sign text-2xl">8 MCP Tools</h3>
            <p className="mt-1 text-sm text-soft">The server checks every call, whatever the assistant says.</p>
          </div>
          {allVerified && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-jain-bg px-3 py-1 text-xs font-bold text-jain">
              <span aria-hidden="true" className="pulse-live h-2 w-2 rounded-full bg-emerald-500" />
              8 of 8 MCP Tools Live
            </span>
          )}
        </div>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {TOOLS.map(([name, does, kind]) => {
            const isLive = verifiedTools.has(name);
            return (
              <div key={name} className="mnc-shadow-sm flex flex-col rounded-2xl border border-line bg-white p-4 transition-colors hover:border-stone-300">
                <dt className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 shrink-0 rounded-full ${isLive ? "bg-emerald-500" : "bg-stone-300"}`}
                    />
                    <code className="rounded-md bg-steel px-1.5 py-0.5 font-mono text-xs font-bold text-ink">{name}</code>
                  </span>
                  {isLive && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-jain-bg px-2 text-[0.68rem] leading-5 font-bold text-jain">
                      <Check aria-hidden="true" className="h-3 w-3" strokeWidth={3} />
                      Live
                    </span>
                  )}
                </dt>
                <dd className="mt-2 flex flex-1 flex-col justify-between gap-2.5 text-xs leading-relaxed text-soft">
                  <span>{does}</span>
                  <span className={`w-fit rounded-full px-2.5 text-[0.68rem] leading-5 font-semibold ${KINDS[kind][1]}`}>
                    {KINDS[kind][0]}
                  </span>
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    </section>
  );
}
