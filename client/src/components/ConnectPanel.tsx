import { useEffect, useState } from "react";
import { Check, Copy, Eye, EyeOff } from "lucide-react";
import { api, ApiError, type McpToken } from "../api";
import { chip, Notice, primaryButton, quietButton } from "./ui";

const KINDS = {
  reads: ["Only reads", "bg-steel text-ink"],
  cart: ["Changes your cart", "bg-leaf-pale text-leaf"],
  summary: ["Makes the summary", "bg-leaf-pale text-leaf"],
  yes: ["Needs your yes", "bg-turmeric text-ink"],
  order: ["Changes an order", "bg-leaf-pale text-leaf"],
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

const CLIENTS = ["Claude Desktop", "Cursor", "Another assistant"] as const;
const EXPIRY_OPTIONS = [1, 7, 30] as const;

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
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tokens, setTokens] = useState<McpToken[]>([]);
  useEffect(() => {
    api.listMcpTokens().then((r) => setTokens(r.tokens), () => {});
  }, [token]);

  async function cancelToken(id: string) {
    setError(null);
    try {
      setTokens((await api.cancelMcpToken(id)).tokens);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The token was not cancelled. Try again.");
    }
  }

  const url = `${window.location.origin}/mcp`;
  // Hidden until asked for, so the token does not end up in a screenshot.
  const shownToken = token ? (visible ? token : "••••••••••••") : "YOUR_TOKEN";

  async function createToken() {
    setError(null);
    try {
      setToken((await api.createMcpToken("Web app MCP token", days)).token);
      setCopied(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The token was not created. Try again.");
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(setupFor(client, url, token ?? "YOUR_TOKEN"));
      setCopied(true);
    } catch {
      setVisible(true);
      setError("Your browser blocked copying. Select the text and copy it yourself.");
    }
  }

  const step = "sign flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-turmeric text-xl";
  return (
    <section aria-labelledby="connect-title" className="mx-auto max-w-5xl">
      <h2 id="connect-title" className="sign max-w-[20ch] text-3xl sm:text-[2.6rem]">
        Order from your own assistant
      </h2>
      <p className="mt-3 max-w-[62ch] text-lg text-soft">
        Twiggy is an MCP server. Claude, Cursor and other assistants can use it with your account. They get the same menus, cart and safety checks as Genie.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-white px-4 py-3">
        <span className="font-semibold">Address</span>
        <code className="min-w-0 flex-1 break-all">{url}</code>
        <span className="text-soft">Streamable HTTP, with your own token</span>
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
                    setCopied(false);
                  }}
                  className={chip(client === name)}
                >
                  {name}
                </button>
              ))}
            </div>
            <p className="mt-3 max-w-[62ch]">{WHERE[client]}</p>
            <p className="mt-1.5 max-w-[62ch] text-soft">{TRIED[client]}</p>
            <pre tabIndex={0} aria-label={`Setup for ${client}`} className="mt-3 overflow-x-auto rounded-xl bg-ink p-4 font-mono text-sm leading-relaxed text-white">
              {setupFor(client, url, shownToken)}
            </pre>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => void copy()} className={quietButton}>
                {copied ? <Check aria-hidden="true" className="h-4 w-4" /> : <Copy aria-hidden="true" className="h-4 w-4" />}
                {copied ? "Copied" : token ? "Copy with my token" : "Copy"}
              </button>
              {token && (
                <button type="button" aria-pressed={visible} onClick={() => setVisible(!visible)} className={quietButton}>
                  {visible ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
                  {visible ? "Hide token" : "Show token"}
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
          <div key={name} className="rounded-xl border border-line bg-white px-4 py-3.5">
            <dt className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <code className="font-bold">{name}</code>
              <span className={`rounded-md px-2 text-sm leading-6 font-semibold ${KINDS[kind][1]}`}>{KINDS[kind][0]}</span>
            </dt>
            <dd className="mt-1 text-soft">{does}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
