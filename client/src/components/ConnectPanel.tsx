import { useEffect, useRef, useState } from "react";
import { Activity, AlertTriangle, Check, Copy, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { api, ApiError, type McpToken, type McpVerifyResult } from "../api";
import { chip, Notice, primaryButton, quietButton } from "./ui";

const KINDS = {
  reads: ["Read-only", "bg-steel text-soft"],
  cart: ["Cart write", "bg-leaf-pale text-leaf"],
  summary: ["Preview", "bg-blue-50 text-blue-800"],
  yes: ["Requires yes", "bg-ink text-white"],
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
const CLIENTS = ["Claude Desktop", "Cursor", "Another assistant"] as const;
const EXPIRY_OPTIONS = [1, 7, 30] as const;

function copyLabelFor(client: (typeof CLIENTS)[number], withRealToken: boolean) {
  const base =
    client === "Another assistant" ? "Copy setup details" : `Copy ${client} config`;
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
  "Another assistant": "Use these details in any assistant that supports MCP over Streamable HTTP.",
};

/** Only what really happened. Update a line here only after a real try. */
const TRIED: Record<(typeof CLIENTS)[number], string> = {
  "Claude Desktop": "Tested: a complete order was placed from Claude Desktop on 23 December 2026.",
  Cursor: "Not tested yet: this follows the format in Cursor's documentation, but nobody has ordered from Cursor.",
  "Another assistant": "Tested with the official Python MCP client. Other assistants have not been tried.",
};

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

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
  // Always keep a safe <YOUR_TOKEN> placeholder unless the user explicitly clicks Reveal token.
  const shownToken = useRealToken ? token! : PLACEHOLDER_TOKEN;

  function announceCopy(target: "url" | "config", ok: boolean) {
    const base = ok ? "Copied" : "Copy failed";
    // Append a no-break space when repeating so VoiceOver re-announces the status.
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

  const step = "num flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink text-sm font-extrabold text-white";
  return (
    <section aria-labelledby="connect-title" className="mx-auto max-w-5xl">
      <p className="text-xs font-bold tracking-wider text-leaf uppercase">Developer Docs · Streamable HTTP MCP</p>
      <h2 id="connect-title" className="sign mt-1.5 max-w-[22ch] text-2xl sm:text-[2.4rem]">
        Order from your own assistant
      </h2>
      <p className="mt-2.5 max-w-[62ch] text-base text-soft">
        Twiggy exposes a stateless MCP server over Streamable HTTP. Claude Desktop, Cursor, and custom agents share the exact same menus, cart, and server-side safety guardrails as Genie.
      </p>

      <div className="mnc-shadow-sm mt-5 space-y-3 rounded-2xl border border-line bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="font-semibold">MCP URL</span>
          <code id="mcp-endpoint-url" className="min-w-0 flex-1 break-all font-medium">
            {url}
          </code>
          <span className="text-[0.95rem] text-soft">Streamable HTTP, bearer token auth</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void copyUrl()} className={quietButton}>
            {urlCopied === "copied" ? <Check aria-hidden="true" className="h-4 w-4 text-veg" /> : <Copy aria-hidden="true" className="h-4 w-4" />}
            Copy MCP URL
          </button>
          <span role="status" className={`min-w-0 text-[0.95rem] font-semibold ${urlCopied === "failed" ? "text-chilli" : "text-veg"}`}>
            {urlNotice}
          </span>
          <button
            type="button"
            onClick={() => void verifyEndpoint()}
            disabled={verifying}
            className={`${primaryButton} sm:ml-auto`}
          >
            {verifying ? (
              <LoaderCircle aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" />
            ) : (
              <Activity aria-hidden="true" className="h-4 w-4" />
            )}
            {verifying ? "Checking /mcp…" : "Verify /mcp endpoint"}
          </button>
        </div>
        {verification && (
          <div
            role={verification.ok && missingTools.length === 0 ? "status" : "alert"}
            className={`rounded-xl border-l-4 px-3.5 py-2.5 text-[0.95rem] ${
              allVerified
                ? "border-veg bg-leaf-pale/60 text-ink"
                : "border-chilli bg-red-50 text-red-950"
            }`}
          >
            {allVerified ? (
              <p className="num flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
                <span className="inline-flex items-center gap-1.5 text-veg">
                  <Check aria-hidden="true" className="h-4 w-4" strokeWidth={3} />
                  /mcp reachable — {verification.tools.length} of {EXPECTED_TOOLS.length} tools verified
                </span>
                <span className="font-normal text-soft">HTTP {verification.status} in {verification.latency_ms} ms</span>
              </p>
            ) : verification.ok ? (
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-chilli" />
                Found {verification.tools.length} tools; missing: {missingTools.join(", ")}.
              </p>
            ) : (
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-chilli" />
                {verification.error ?? "Could not verify /mcp endpoint."}
              </p>
            )}
          </div>
        )}
      </div>

      <ol className="mt-8 space-y-9">
        <li className="flex gap-4">
          <span aria-hidden="true" className={step}>1</span>
          <div className="min-w-0 flex-1">
            <h3 className="text-xl leading-10 font-bold">Create a token</h3>
            <p className="max-w-[62ch] text-soft">It works like a password for your account. Anyone who has it can order as you, so do not share it.</p>
            {token ? (
              <p className="mt-3 flex items-center gap-2 font-semibold text-veg">
                <Check aria-hidden="true" className="h-5 w-5" strokeWidth={3} />
                Your token is in the setup below. It is shown only now, so copy it before you leave this page.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                <div>
                  <p className="mb-1.5 text-[0.95rem] font-semibold">How long should it work?</p>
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
                <button type="button" onClick={() => void createToken()} className={primaryButton}>
                  Create a token
                </button>
              </div>
            )}
          </div>
        </li>
        <li className="flex gap-4">
          <span aria-hidden="true" className={step}>2</span>
          <div className="min-w-0 flex-1">
            <h3 className="text-xl leading-10 font-bold">Add Twiggy to your assistant</h3>
            <div role="group" aria-label="Your assistant" className="mt-1 flex flex-wrap gap-2">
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
                  className={chip(client === name)}
                >
                  {name}
                </button>
              ))}
            </div>
            <p className="mt-3 max-w-[62ch]">{WHERE[client]}</p>
            <p className="mt-1.5 max-w-[62ch] text-soft">{TRIED[client]}</p>
            <div className="mt-3 overflow-hidden rounded-xl border border-stone-800 bg-charcoal">
              <div className="flex items-center justify-between border-b border-stone-800 bg-black/25 px-4 py-2 text-xs font-medium text-stone-400">
                <span>{client === "Another assistant" ? "HTTP Streamable Config" : client === "Cursor" ? "~/.cursor/mcp.json" : "claude_desktop_config.json"}</span>
                <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-stone-300 uppercase">
                  {client === "Another assistant" ? "HTTP" : "JSON"}
                </span>
              </div>
              <pre tabIndex={0} aria-label={`Setup for ${client}`} className="overflow-x-auto p-4 font-mono text-sm leading-relaxed text-stone-100">
                {setupFor(client, url, shownToken)}
              </pre>
            </div>
            {token && !visible && (
              <p className="mt-2 text-[0.95rem] text-soft">
                Token is hidden. Copy uses <code>{PLACEHOLDER_TOKEN}</code> unless you click Reveal token.
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => void copyConfig()} className={quietButton}>
                {configCopied === "copied" ? <Check aria-hidden="true" className="h-4 w-4 text-veg" /> : <Copy aria-hidden="true" className="h-4 w-4" />}
                {copyLabelFor(client, useRealToken)}
              </button>
              <span role="status" className={`min-w-0 text-[0.95rem] font-semibold ${configCopied === "failed" ? "text-chilli" : "text-veg"}`}>
                {configNotice}
              </span>
              {token && (
                <button type="button" aria-pressed={visible} onClick={() => setVisible(!visible)} className={quietButton}>
                  {visible ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
                  {visible ? "Hide token" : "Reveal token"}
                </button>
              )}
            </div>
            {error && (
              <div className="mt-3">
                <Notice tone="error">{error}</Notice>
              </div>
            )}
          </div>
        </li>
        <li className="flex gap-4">
          <span aria-hidden="true" className={step}>3</span>
          <div className="min-w-0 flex-1">
            <h3 className="text-xl leading-10 font-bold">Ask for food</h3>
            <p className="max-w-[62ch]">
              For example: “Using Twiggy, find me a dosa under ₹300 and show me the order summary.” Nothing is ordered until you say yes, and the order shows up here too.
            </p>
          </div>
        </li>
      </ol>

      {tokens.length > 0 && (
        <>
          <h3 className="sign mt-12 text-2xl">Your tokens</h3>
          <p className="mt-1 text-soft">Cancel one, and the assistant that has it loses access at once.</p>
        <ul aria-label="Your tokens" className="mt-3 divide-y divide-line rounded-xl border border-line bg-white px-4">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-4 py-2">
              <span className="min-w-0">
                <span className="block truncate font-semibold">Made on {day(t.created_at)}</span>
                <span className="text-[0.95rem] text-soft">
                  {t.last_used_at ? `Last used on ${day(t.last_used_at)}` : "Not used yet"}
                  {t.expires_at && `, stops working on ${day(t.expires_at)}`}
                </span>
              </span>
              <button type="button" aria-label={`Cancel the token made on ${day(t.created_at)}`} onClick={() => void cancelToken(t.id)} className="min-h-11 shrink-0 rounded-lg border border-chilli/50 bg-white px-4 font-semibold text-chilli hover:border-chilli hover:bg-red-50">
                Cancel
              </button>
            </li>
          ))}
        </ul>
        </>
      )}
      <h3 className="sign mt-12 text-2xl">What your assistant can do</h3>
      <p className="mt-1 text-soft">Eight tools. The server checks each call, whatever the assistant says.</p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        {TOOLS.map(([name, does, kind]) => (
          <div key={name} className="mnc-shadow-sm rounded-xl border border-line bg-white px-4 py-3.5 transition-colors hover:border-slate-300">
            <dt className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <code className="rounded-md bg-[#F6F7F9] px-1.5 py-0.5 text-[0.85rem] font-bold text-ink">{name}</code>
                {verifiedTools.has(name) && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-jain-bg px-2 text-xs leading-5 font-bold text-jain">
                    <Check aria-hidden="true" className="h-3 w-3" strokeWidth={3} />
                    Live
                  </span>
                )}
              </span>
              <span className={`rounded-full px-2.5 text-xs leading-6 font-semibold ${KINDS[kind][1]}`}>{KINDS[kind][0]}</span>
            </dt>
            <dd className="mt-1.5 text-sm text-soft">{does}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
