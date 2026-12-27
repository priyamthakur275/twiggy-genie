import { primaryButton, quietButton } from "./ui";

interface HelpPanelProps {
  onBrowse: () => void;
  onConnect: () => void;
}

const HELP_ITEMS: ReadonlyArray<{ question: string; answer: string }> = [
  {
    question: "How do I order with Genie?",
    answer:
      "Tell Genie what you feel like eating in English, Hindi or Hinglish. It searches open restaurants in your city that fit your saved diet and allergies, adds dishes to your cart, and shows the full order summary before anything is placed. You can also browse Restaurants and add dishes yourself.",
  },
  {
    question: "Will it order without asking me?",
    answer:
      "No. Genie on our site always shows the full bill, delivery time and address first and waits for your reply before ordering. External apps like Claude or Cursor are instructed to ask you first, though we cannot see their chat window. Every order still checks your diet, listed allergies, budget, opening hours and a one-time confirmation code that holds for 10 minutes — and totals above ₹2,000 or your saved budget need a second confirmation.",
  },
  {
    question: "How are my allergies checked?",
    answer:
      "Your saved diet (Vegetarian, Jain, Eggetarian or Non-veg) and allergies (dairy, gluten, soy, peanut, tree nut, egg and shellfish) are checked against the allergens listed for each dish. Dishes that list your allergens are hidden from menus and blocked from your cart. For a serious allergy, always ask the restaurant directly.",
  },
  {
    question: "Can I cancel an order?",
    answer:
      "Yes, during the first two stages: Placed (waiting for the restaurant to accept) and Accepted. Once the restaurant starts Cooking, or the order is on the way or delivered, it can no longer be cancelled. You can cancel from the Orders page or by asking Genie.",
  },
  {
    question: "Can I order with friends?",
    answer:
      "Yes. Open any open restaurant menu and press Order with friends to share a link. Up to 10 signed-in people can add dishes for 1 hour, and everyone sees only first names and dishes, never each other's address, diet or allergies. Every dish must fit both the person adding it and the host's food rules. The host closes the group to move the dishes into their cart, then reviews and confirms the order.",
  },
  {
    question: "Can I speak my order?",
    answer:
      "Yes. In Genie chat, tap the microphone to speak in English or Hindi. If your browser does not support built-in speech recognition (such as Brave or Firefox), Twiggy records up to 15 seconds of audio and transcribes it automatically. You can also turn on Read replies aloud to hear Genie, with an automatic fallback to your browser's built-in voice if the natural voice is temporarily unavailable.",
  },
  {
    question: "Can I disconnect Claude or Cursor anytime?",
    answer:
      "Yes. Open the Connect page and press Disconnect next to any connected app to remove its access right away. Keys also expire automatically after 1, 7 or 30 days, and changing your password in your food profile signs out every connected app and other login immediately.",
  },
  {
    question: "Is this a real delivery?",
    answer:
      "No. This is a demo with sample restaurants across Bengaluru, Chennai, Delhi, Hyderabad, Mumbai and Pune. No payment is taken and no food is delivered. Demo orders step through tracking updates about once a minute so you can see live progress from Placed to Delivered.",
  },
];

export function HelpPanel({ onBrowse, onConnect }: HelpPanelProps) {
  return (
    <section aria-labelledby="help-title" className="mx-auto max-w-[47.5rem] pb-28 lg:pb-8">
      <h2 id="help-title" className="sign text-2xl text-ink sm:text-[2.25rem]">
        Help
      </h2>
      <p className="mt-2.5 max-w-[60ch] text-base text-soft">
        Straight answers about ordering, allergy checks, voice and how this demo works.
      </p>

      <div className="mt-6 space-y-4">
        {HELP_ITEMS.map(({ question, answer }) => (
          <article key={question} className="mnc-shadow-sm rounded-2xl border border-line bg-white p-5 sm:p-6">
            <h3 className="sign text-lg text-ink">{question}</h3>
            <p className="mt-2 text-sm leading-relaxed text-soft sm:text-base">{answer}</p>
          </article>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" onClick={onBrowse} className={`${primaryButton} min-h-11 px-5`}>
          See restaurants
        </button>
        <button type="button" onClick={onConnect} className={`${quietButton} min-h-11 px-5`}>
          Connect
        </button>
      </div>
    </section>
  );
}
