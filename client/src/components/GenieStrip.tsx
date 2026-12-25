import { useState, type FormEvent } from "react";
import { ArrowUp } from "lucide-react";
import { Genie, type GenieMood } from "./Genie";

interface GenieStripProps {
  title: string;
  /** Questions that make sense on this page. A tap sends one to Genie. */
  asks: string[];
  placeholder: string;
  mood?: GenieMood;
  /** Put before the typed words, so that Genie knows what they are about. */
  about?: (text: string) => string;
  onAsk: (message: string) => void;
}

/** Obsidian AI co-pilot strip right where food questions arise. */
export function GenieStrip({ title, asks, placeholder, about = (text) => text, onAsk }: GenieStripProps) {
  const [text, setText] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    const wanted = text.trim();
    if (!wanted) return;
    setText("");
    onAsk(about(wanted));
  }

  return (
    <section aria-label="Ask Genie about this page" className="obsidian-surface flex items-start gap-3 rounded-2xl p-4 text-white sm:gap-4 sm:p-5">
      <span aria-hidden="true" className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-inset ring-white/15 sm:h-11 sm:w-11">
        <Genie bare className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-bold text-white sm:text-base">{title}</h3>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.08] px-2 py-0.5 text-[0.68rem] font-semibold text-stone-200">
            <span aria-hidden="true" className="pulse-live h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Live
          </span>
        </div>
        <form onSubmit={submit} className="mt-2.5 flex max-w-2xl items-center gap-1 rounded-xl border border-white/15 bg-white/[0.09] p-1 focus-within:border-orange-400/80">
          <input
            aria-label={title}
            value={text}
            maxLength={500}
            onChange={(e) => setText(e.target.value)}
            placeholder={placeholder}
            className="min-h-10 min-w-0 flex-1 bg-transparent px-3 text-sm text-white !shadow-none !outline-none placeholder:text-stone-300/80 sm:text-base"
          />
          <button type="submit" aria-label="Ask Genie" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-leaf text-white hover:bg-leaf-dark">
            <ArrowUp aria-hidden="true" className="h-4 w-4" strokeWidth={2.5} />
          </button>
        </form>
        <ul aria-label="Things to ask Genie here" className="no-bar relative mt-2.5 flex gap-2 overflow-x-auto lg:flex-wrap">
          {asks.map((ask) => (
            <li key={ask} className="shrink-0">
              <button
                type="button"
                onClick={() => onAsk(ask)}
                className="min-h-9 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-xs font-medium text-stone-100 hover:border-orange-300/60 hover:bg-white/[0.12] sm:text-sm"
              >
                {ask}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
