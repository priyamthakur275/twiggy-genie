import { useEffect, useRef, useState } from "react";
import { Activity, AlertTriangle, Check, ChevronDown, Copy, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { api, ApiError, type McpToken, type McpVerifyResult } from "../api";
import { chip, Notice, primaryButton, quietButton } from "./ui";

/** The eight tools of the server, in the order that people use them. */
const TOOLS: Array<[name: string, does: string]> = [
  ["search_restaurants", "Finds restaurants and dishes that fit your diet, allergies, price and time"],
  ["get_menu", "Reads one menu, without the dishes that do not fit you"],
  ["add_to_cart", "Puts a dish in your cart, or changes how many"],
  ["view_cart", "Shows your cart and its total"],
  ["preview_order", "Checks everything and creates a one-time confirmation code"],
  ["place_order", "Places the order with your one-time confirmation code"],
  ["track_order", "Tells you where your order is"],
  ["cancel_order", "Cancels an order while that is still possible"],
];

const EXPECTED_TOOLS = TOOLS.map(([name]) => name);
const PLACEHOLDER_KEY = "<YOUR_KEY>";
const CLIENTS = ["Claude Desktop", "Cursor", "Other"] as const;
const EXPIRY_OPTIONS = [1, 7, 30] as const;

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

function setupFor(client: (typeof CLIENTS)[number], url: string, key: string) {
  const header = `Bearer ${key}`;
  if (client === "Cursor") {
    return JSON.stringify({ mcpServers: { "twiggy-genie": { url, headers: { Authorization: header } } } }, null, 2);
  }
  if (client === "Claude Desktop") {
    const args = ["-y", "mcp-remote", url, "--header", `Authorization: ${header}`];
    return JSON.stringify({ mcpServers: { "twiggy-genie": { command: "npx", args } } }, null, 2);
  }
  return `Address:   ${url}\nTransport: Streamable HTTP\nHeader:    Authorization: ${header}`;
}

const WHERE: Record<(typeof CLIENTS)[number], string> = {
  "Claude Desktop": "Open Settings, then Developer, then Edit Config. Paste this, save the file, and restart Claude Desktop. It needs Node.js.",
  Cursor: "Open Cursor Settings, then Tools & Integrations, paste this into your config file, and restart Cursor.",
  Other: "Paste these details into any other app that connects to Twiggy.",
};

/** Only what really happened. Update a line here only after a real try. */
const TRIED: Record<(typeof CLIENTS)[number], string> = {
  "Claude Desktop": "Tested: a complete order was placed from Claude Desktop on 23 December 2026.",
  Cursor: "Not tested yet: this follows Cursor's documented format, but nobody has ordered from Cursor.",
  Other: "Tested with a Python client. Other apps have not been tried.",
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
          return (
            <div key={i} className="text-stone-300">
              {line}
            </div>
          );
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
  const [setupOpen, setSetupOpen] = useState(false);
  const [devOpen, setDevOpen] = useState(false);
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

  const url = `${window.location.origin}/mcp`;
  const useRealKey = Boolean(token && visible);
  const shownKey = useRealKey ? token! : PLACEHOLDER_KEY;
  const setupCode = setupFor(client, url, shownKey);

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

  async function createKey() {
    setError(null);
    try {
      setToken((await api.createMcpToken("Web app MCP token", days)).token);
      setVisible(false);
      setConfigCopied("idle");
      setConfigNotice("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Your key was not created. Try again.");
    }
  }

  async function disconnectApp(id: string) {
    setError(null);
    try {
      setTokens((await api.cancelMcpToken(id)).tokens);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not disconnect this app. Try again.");
    }
  }

  async function copySetup() {
    setError(null);
    const ok = await writeClipboard(setupFor(client, url, shownKey));
    announceCopy("config", ok);
    if (!ok) setError("Your browser blocked copying. Open the setup and copy it yourself.");
  }

  async function copyUrl() {
    setError(null);
    const ok = await writeClipboard(url);
    announceCopy("url", ok);
    if (!ok) setError("Your browser blocked copying. Select the address and copy it yourself.");
  }

  async function checkConnection() {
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

  function toggleKeyVisibility() {
    const next = !visible;
    setVisible(next);
    if (next) setSetupOpen(true);
  }

  const verifiedTools = new Set(verification?.ok ? verification.tools : []);
  const missingTools = verification?.ok ? EXPECTED_TOOLS.filter((t) => !verifiedTools.has(t)) : [];
  const allVerified = Boolean(verification?.ok && missingTools.length === 0 && verification.tools.length === EXPECTED_TOOLS.length);

  return (
    <section aria-labelledby="connect-title" className="mx-auto max-w-[47.5rem] pb-28 lg:pb-8">
      <h2 id="connect-title" className="sign text-2xl text-ink sm:text-[2.25rem]">
        Order from Claude or Cursor
      </h2>
      <p className="mt-2.5 max-w-[60ch] text-base text-soft">
        Connect your Twiggy account once. Then ask Claude or Cursor for food, and it uses your diet, allergies and cart from here.
      </p>

      <ol className="mt-6 space-y-4">
        {/* Step 1: Choose your app */}
        <li className="mnc-card rounded-2xl border border-line bg-white p-5 sm:p-6">
          <div className="flex items-start gap-3.5">
            <span aria-hidden="true" className="num flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-obsidian text-sm font-bold text-white">
              1
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="sign pt-0.5 text-lg text-ink sm:text-xl">
                <span className="sr-only">Step 1: </span>Choose your app
              </h3>
              <div role="group" aria-label="Choose your app" className="mt-3.5 flex flex-wrap gap-2">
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
                    className={`${chip(client === name)} min-h-11`}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <p className="mt-2.5 text-xs text-soft">{TRIED[client]}</p>
            </div>
          </div>
        </li>

        {/* Step 2: Create your key */}
        <li className="mnc-card rounded-2xl border border-line bg-white p-5 sm:p-6">
          <div className="flex items-start gap-3.5">
            <span aria-hidden="true" className="num flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-obsidian text-sm font-bold text-white">
              2
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="sign pt-0.5 text-lg text-ink sm:text-xl">
                <span className="sr-only">Step 2: </span>Create your key
              </h3>
              <p className="mt-1.5 text-sm text-soft">
                The key lets the app use your account. Keep it private, like a password.
              </p>

              <div className="mt-4 space-y-3.5">
                <div>
                  <p className="mb-2 text-sm font-semibold text-ink">How long should it work?</p>
                  <div role="group" aria-label="How long should it work?" className="flex flex-wrap gap-2">
                    {EXPIRY_OPTIONS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={days === option}
                        onClick={() => setDays(option)}
                        className={`${chip(days === option)} min-h-11`}
                      >
                        {option === 1 ? "1 day" : `${option} days`}
                      </button>
                    ))}
                  </div>
                </div>

                {token ? (
                  <p role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-jain-bg px-3.5 py-2.5 text-sm font-semibold text-jain">
                    <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={3} />
                    Your key is ready. It is shown only once, so copy your setup before you leave this page.
                  </p>
                ) : (
                  <button type="button" onClick={() => void createKey()} className={`${primaryButton} min-h-11 w-full sm:w-auto`}>
                    Create a key
                  </button>
                )}

                {error && <Notice tone="error">{error}</Notice>}
              </div>
            </div>
          </div>
        </li>

        {/* Step 3: Copy the setup */}
        <li className="mnc-card rounded-2xl border border-line bg-white p-5 sm:p-6">
          <div className="flex items-start gap-3.5">
            <span aria-hidden="true" className="num flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-obsidian text-sm font-bold text-white">
              3
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="sign pt-0.5 text-lg text-ink sm:text-xl">
                <span className="sr-only">Step 3: </span>Copy the setup
              </h3>
              <p className="mt-1.5 text-sm text-soft">{WHERE[client]}</p>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button type="button" onClick={() => void copySetup()} className={`${primaryButton} min-h-11`}>
                  {configCopied === "copied" ? <Check aria-hidden="true" className="h-4 w-4" /> : <Copy aria-hidden="true" className="h-4 w-4" />}
                  Copy setup
                </button>
                {token && (
                  <button type="button" aria-pressed={visible} onClick={toggleKeyVisibility} className={`${quietButton} min-h-11`}>
                    {visible ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
                    {visible ? "Hide key" : "Show key"}
                  </button>
                )}
                <span role="status" className={`min-w-0 text-sm font-semibold ${configCopied === "failed" ? "text-chilli" : "text-jain"}`}>
                  {configNotice}
                </span>
              </div>

              <p className="mt-2.5 text-xs text-soft">
                {!token
                  ? `Create a key in step 2 first. Until then, Copy setup uses ${PLACEHOLDER_KEY} as a placeholder.`
                  : visible
                    ? "Your key is shown only once. Copy setup includes your private key, so keep it safe."
                    : `Your key is hidden and shown only once. Copy setup uses ${PLACEHOLDER_KEY} until you press Show key.`}
              </p>

              <div className="mt-4 border-t border-line pt-3.5">
                <button
                  type="button"
                  aria-expanded={setupOpen}
                  aria-controls="connect-setup-code"
                  onClick={() => setSetupOpen(!setupOpen)}
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink hover:text-leaf"
                >
                  <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 transition-transform ${setupOpen ? "rotate-180" : ""}`} />
                  <span>Show the setup</span>
                </button>

                <div id="connect-setup-code" hidden={!setupOpen}>
                  {setupOpen && (
                    <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-terminal text-stone-100">
                      <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2 text-xs font-medium text-stone-300">
                        <span className="font-mono">
                          {client === "Other" ? "Connection details" : client === "Cursor" ? "~/.cursor/mcp.json" : "claude_desktop_config.json"}
                        </span>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-stone-200 uppercase">
                          {client === "Other" ? "HTTP" : "JSON"}
                        </span>
                      </div>
                      <pre tabIndex={0} aria-label={`Setup for ${client}`} className="overflow-x-auto p-4 font-mono text-xs leading-relaxed sm:text-sm">
                        {client === "Other" ? <span className="text-emerald-200">{setupCode}</span> : <JsonHighlight code={setupCode} />}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </li>
      </ol>

      {/* Try asking */}
      <section aria-labelledby="try-asking-title" className="mnc-shadow-sm mt-6 rounded-2xl border border-line bg-white p-5 sm:p-6">
        <h3 id="try-asking-title" className="sign text-lg text-ink">
          Try asking
        </h3>
        <p className="mt-2.5 rounded-xl border border-line bg-steel/60 px-4 py-3 text-sm font-medium text-ink">
          “Find me a dosa under ₹300 and show me the order summary.”
        </p>
        <p className="mt-2 text-xs text-soft">
          These apps are instructed to ask you before ordering, and the order shows up in your Orders tab too.
        </p>
      </section>

      {/* Connected apps (shown only if at least one exists) */}
      {tokens.length > 0 && (
        <section aria-labelledby="connected-apps-title" className="mnc-shadow-sm mt-6 rounded-2xl border border-line bg-white p-5 sm:p-6">
          <h3 id="connected-apps-title" className="sign text-lg text-ink">
            Connected apps
          </h3>
          <p className="mt-1 text-xs text-soft">Disconnect an app and it loses access right away.</p>
          <ul aria-label="Connected apps" className="mt-3 divide-y divide-line rounded-xl border border-line bg-white px-4">
            {tokens.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink">Made on {day(t.created_at)}</span>
                  <span className="num text-xs text-soft">
                    {t.last_used_at ? `Last used ${day(t.last_used_at)}` : "Not used yet"}
                    {t.expires_at ? `, expires ${day(t.expires_at)}` : ""}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Disconnect app made on ${day(t.created_at)}`}
                  onClick={() => void disconnectApp(t.id)}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-chilli/40 bg-white px-3.5 text-sm font-semibold text-chilli hover:border-chilli hover:bg-red-50"
                >
                  Disconnect
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Closed "For developers" disclosure */}
      <div className="mt-6 rounded-2xl border border-line bg-white">
        <h3>
          <button
            type="button"
            aria-expanded={devOpen}
            aria-controls="connect-dev-panel"
            onClick={() => setDevOpen(!devOpen)}
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl px-5 py-3.5 text-left text-base font-bold text-ink hover:bg-steel/60 sm:px-6"
          >
            <span>For developers</span>
            <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-soft transition-transform ${devOpen ? "rotate-180" : ""}`} />
          </button>
        </h3>
        <div id="connect-dev-panel" hidden={!devOpen}>
          {devOpen && (
            <div className="space-y-5 border-t border-line px-5 py-5 sm:px-6">
              <p className="text-sm text-soft">
                Streamable HTTP MCP endpoint. Authenticate each POST request with{" "}
                <code className="rounded bg-steel px-1.5 py-0.5 font-mono text-xs text-ink">Authorization: Bearer &lt;key&gt;</code>.
              </p>

              <div className="flex min-w-0 items-center gap-2 rounded-xl bg-terminal p-3 text-stone-100">
                <div role="region" aria-label="MCP endpoint URL" tabIndex={0} className="no-bar min-w-0 flex-1 overflow-x-auto rounded">
                  <code id="mcp-endpoint-url" className="block whitespace-nowrap font-mono text-xs font-medium text-emerald-300 sm:text-sm">
                    {url}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => void copyUrl()}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20"
                >
                  {urlCopied === "copied" ? <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-400" /> : <Copy aria-hidden="true" className="h-3.5 w-3.5" />}
                  Copy URL
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => void checkConnection()} disabled={verifying} className={`${quietButton} min-h-11`}>
                  {verifying ? <LoaderCircle aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" /> : <Activity aria-hidden="true" className="h-4 w-4" />}
                  {verifying ? "Checking…" : "Check connection"}
                </button>
                <span role="status" className={`min-w-0 text-sm font-semibold ${urlCopied === "failed" ? "text-chilli" : "text-jain"}`}>
                  {urlNotice}
                </span>
              </div>

              {verification && (
                <div
                  role={verification.ok && missingTools.length === 0 ? "status" : "alert"}
                  className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                    allVerified ? "border-emerald-200 bg-jain-bg text-jain" : "border-red-200 bg-red-50 text-red-950"
                  }`}
                >
                  {allVerified ? (
                    <p className="num flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        <Check aria-hidden="true" className="h-4 w-4" strokeWidth={3} />
                        /mcp reachable, {verification.tools.length} of {EXPECTED_TOOLS.length} tools ready
                      </span>
                      <span className="font-mono text-xs text-soft">
                        HTTP {verification.status}, {verification.latency_ms} ms
                      </span>
                    </p>
                  ) : verification.ok ? (
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                      <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
                      Found {verification.tools.length} tools; missing: {missingTools.join(", ")}.
                    </p>
                  ) : (
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                      <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
                      {verification.error ?? "Could not verify /mcp endpoint."}
                    </p>
                  )}
                </div>
              )}

              <div>
                <h4 className="text-sm font-bold text-ink">Available tools</h4>
                <ul className="mt-2 divide-y divide-line rounded-xl border border-line px-3.5">
                  {TOOLS.map(([name, does]) => {
                    const isLive = verifiedTools.has(name);
                    return (
                      <li key={name} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2.5 text-sm">
                        <span className="flex items-center gap-2">
                          <code className="rounded bg-steel px-1.5 py-0.5 font-mono text-xs font-bold text-ink">{name}</code>
                          {isLive && (
                            <span className="rounded-full bg-jain-bg px-2 text-xs leading-5 font-bold text-jain">Live</span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1 text-xs text-soft sm:text-right">{does}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
