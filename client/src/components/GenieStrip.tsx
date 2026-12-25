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

/** Genie, right where the question comes up: type or tap, and the answer opens beside the page. */
export function GenieStrip({ title, asks, placeholder, mood, about = (text) => text, onAsk }: GenieStripProps) {
  const [text, setText] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    const wanted = text.trim();
    if (!wanted) return;
    setText("");
    onAsk(about(wanted));
  }

  return (
    <section aria-label="Ask Genie about this page" className="flex items-end gap-2.5 rounded-2xl bg-leaf px-3 pt-3 text-white sm:gap-5 sm:px-6 sm:pt-4">
      <Genie mood={mood} className="-mb-1 h-18 w-14 sm:h-28 sm:w-26" />
      <div className="min-w-0 flex-1 pb-3 sm:pb-4">
        <h3 className="text-base leading-tight font-bold text-turmeric sm:text-xl">{title}</h3>
        <form onSubmit={submit} className="mt-2 flex max-w-2xl items-center gap-1 rounded-xl bg-white p-1">
          <input
            aria-label={title}
            value={text}
            maxLength={500}
            onChange={(e) => setText(e.target.value)}
            placeholder={placeholder}
            className="min-h-11 min-w-0 flex-1 bg-transparent px-3 text-ink !shadow-none !outline-none placeholder:text-soft"
          />
          <button type="submit" aria-label="Ask Genie" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-turmeric text-ink hover:brightness-95">
            <ArrowUp aria-hidden="true" className="h-5 w-5" strokeWidth={2.5} />
          </button>
        </form>
        <ul aria-label="Things to ask Genie here" className="no-bar relative mt-2 flex gap-2 overflow-x-auto lg:flex-wrap">
          {asks.map((ask) => (
            <li key={ask} className="shrink-0">
              <button type="button" onClick={() => onAsk(ask)} className="min-h-10 rounded-full border border-white/40 px-3.5 py-1 font-medium hover:border-turmeric hover:bg-leaf-dark">
                {ask}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
