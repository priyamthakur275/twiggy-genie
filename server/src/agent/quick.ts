/**
 * Whole-message shortcuts that Genie can answer straight through `/mcp` with no AI call.
 *
 * Strict rules:
 * - Match the ENTIRE message only. If anything extra or unclear is present, return null so the AI reads it.
 * - Never place an order, never edit a cart, and never interpret a "yes".
 */

export type QuickTool = "track_order" | "view_cart" | "preview_order";
export type QuickLanguage = "en" | "hinglish" | "hi";

export interface QuickMatch {
  tool: QuickTool;
  language: QuickLanguage;
}

const EXACT_PHRASES: Array<{ tool: QuickTool; language: QuickLanguage; phrases: string[] }> = [
  {
    tool: "track_order",
    language: "en",
    phrases: [
      "where is my order",
      "where's my order",
      "wheres my order",
      "track my order",
      "track order",
      "order status",
      "show my order status",
      "check my order status",
      "what is my order status",
      "what's my order status",
    ],
  },
  {
    tool: "track_order",
    language: "hinglish",
    phrases: [
      "mera order kahan hai",
      "mera order kaha hai",
      "mera order kahaan hai",
      "order kahan hai",
      "order kaha hai",
      "order kahaan hai",
      "mera order track karo",
      "order track karo",
      "order status batao",
    ],
  },
  {
    tool: "track_order",
    language: "hi",
    phrases: [
      "मेरा ऑर्डर कहाँ है",
      "मेरा ऑर्डर कहां है",
      "ऑर्डर कहाँ है",
      "ऑर्डर कहां है",
      "मेरा ऑर्डर ट्रैक करो",
      "ऑर्डर ट्रैक करो",
      "मेरे ऑर्डर का स्टेटस",
    ],
  },
  {
    tool: "view_cart",
    language: "en",
    phrases: [
      "show my cart",
      "show cart",
      "view my cart",
      "view cart",
      "what is in my cart",
      "what's in my cart",
      "whats in my cart",
      "check my cart",
      "open my cart",
      "my cart",
    ],
  },
  {
    tool: "view_cart",
    language: "hinglish",
    phrases: [
      "cart dikhao",
      "mera cart dikhao",
      "cart dikha do",
      "mera cart dikha do",
      "cart mein kya hai",
      "mere cart mein kya hai",
    ],
  },
  {
    tool: "view_cart",
    language: "hi",
    phrases: [
      "मेरा कार्ट दिखाओ",
      "कार्ट दिखाओ",
      "मेरे कार्ट में क्या है",
      "कार्ट में क्या है",
    ],
  },
  {
    tool: "preview_order",
    language: "en",
    phrases: [
      "show my order summary",
      "show order summary",
      "order summary",
      "preview my order",
      "preview order",
      "review my order",
    ],
  },
];

const LOOKUP = new Map<string, QuickMatch>();
for (const group of EXACT_PHRASES) {
  for (const phrase of group.phrases) {
    LOOKUP.set(phrase, { tool: group.tool, language: group.language });
  }
}

function normalizeMessage(message: string): string {
  return message
    .trim()
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.!?।]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchQuickRequest(message: string): QuickMatch | null {
  const normalized = normalizeMessage(message);
  if (!normalized) return null;
  const direct = LOOKUP.get(normalized);
  if (direct) return direct;
  // Allow only a lone leading or trailing "please" on English phrases.
  const withoutPlease = normalized.replace(/^please\s+|\s+please$/g, "").trim();
  if (withoutPlease !== normalized) {
    const match = LOOKUP.get(withoutPlease);
    if (match && match.language === "en") return match;
  }
  return null;
}

const STATUS_TEXT: Record<QuickLanguage, Record<string, string>> = {
  en: {
    PLACED: "placed",
    ACCEPTED: "accepted",
    PREPARING: "being prepared",
    OUT_FOR_DELIVERY: "out for delivery",
    DELIVERED: "delivered",
    CANCELLED: "cancelled",
  },
  hinglish: {
    PLACED: "place ho gaya hai",
    ACCEPTED: "accept ho gaya hai",
    PREPARING: "ban raha hai",
    OUT_FOR_DELIVERY: "delivery ke liye nikal chuka hai",
    DELIVERED: "deliver ho gaya hai",
    CANCELLED: "cancel ho gaya hai",
  },
  hi: {
    PLACED: "प्लेस हो गया है",
    ACCEPTED: "स्वीकार हो गया है",
    PREPARING: "बन रहा है",
    OUT_FOR_DELIVERY: "डिलीवरी के लिए निकल चुका है",
    DELIVERED: "डिलीवर हो गया है",
    CANCELLED: "रद्द हो गया है",
  },
};

type ItemLike = { name?: string; quantity?: number; line_total?: number; unit_price?: number };

function formatItems(items: ItemLike[]): string {
  return items
    .map((item) => {
      const qty = Number(item.quantity ?? 1);
      const name = String(item.name ?? "Item");
      const price = typeof item.line_total === "number" ? ` (₹${item.line_total})` : "";
      return `${qty} × ${name}${price}`;
    })
    .join(", ");
}

function userFacingWarnings(
  data: Record<string, unknown>,
  language: QuickLanguage
): string[] {
  const out: string[] = [];
  const total = Number(data.total_amount ?? 0);
  const budget = Number(data.budget_limit ?? 0);
  const highValue = Number(data.high_value_threshold ?? 2000);
  const overBudget = Boolean(data.over_budget);
  const needsHighValue = Boolean(data.requires_high_value_approval);

  const limits = [overBudget && budget > 0 ? budget : null, needsHighValue ? highValue : null];
  if (limits.some((limit) => limit !== null)) {
    const names: Record<QuickLanguage, [string, string]> = {
      en: ["your saved budget of ", ""], hinglish: ["aapke saved budget ", ""], hi: ["आपके सेव किए बजट ", ""],
    };
    const over = limits
      .flatMap((limit, i) => (limit === null ? [] : [`${names[language][i]}₹${limit.toLocaleString("en-IN")}`]))
      .join({ en: " and over ", hinglish: " aur ", hi: " और " }[language]);
    out.push(
      language === "hi"
        ? `यह कुल ₹${total} ${over} से ज़्यादा है। पक्का करने के लिए एक बार और हाँ बोलना होगा।`
        : language === "hinglish"
          ? `Ye total ₹${total} ${over} se zyada hai. Confirm karne ke liye ek baar aur haan bolna hoga.`
          : `This total of ₹${total} is over ${over}, so you will need to confirm a second time.`
    );
  }

  // Keep any other backend warning that is not the raw internal budget/high-value phrasing.
  if (Array.isArray(data.warnings)) {
    for (const raw of data.warnings) {
      const text = String(raw).trim();
      if (!text) continue;
      const isCovered =
        (overBudget && /saved budget/i.test(text)) ||
        (needsHighValue && /exceeds ₹\d+|calling place_order/i.test(text));
      if (!isCovered) out.push(text);
    }
  }
  return out;
}

export function formatQuickReply(
  match: QuickMatch,
  isError: boolean,
  rawData: unknown
): string {
  const data = (rawData && typeof rawData === "object" ? rawData : {}) as Record<string, unknown>;
  const lang = match.language;

  if (match.tool === "track_order") {
    if (isError) {
      if (data.error === "ORDER_NOT_FOUND") {
        if (lang === "hi") {
          return "आपने अभी तक कोई ऑर्डर नहीं किया है। अपना पहला ऑर्डर करने के लिए कोई डिश खोजें या मेन्यू देखें।";
        }
        if (lang === "hinglish") {
          return "Aapne abhi tak koi order nahi kiya hai. Pehla order karne ke liye koi dish search karein ya menu dekhein.";
        }
        return "You have no orders yet. Search for a dish or browse the menu to place your first order.";
      }
      return String(
        data.message ??
          (lang === "hi"
            ? "अभी ऑर्डर की जानकारी नहीं मिल पाई।"
            : lang === "hinglish"
              ? "Abhi order ki jaankari nahi mil paayi."
              : "Could not load your order status right now.")
      );
    }

    const orderId = String(data.order_id ?? "");
    const statusKey = String(data.status ?? "");
    const status = STATUS_TEXT[lang][statusKey] ?? statusKey.replace(/_/g, " ").toLowerCase();
    const restaurant = String(data.restaurant_name ?? "");
    const total = Number(data.total_amount ?? 0);
    const eta = Number(data.eta_minutes ?? 0);
    const address = String(data.delivery_address ?? "");

    // The estimate was made when the order was placed. Saying it again later would promise a wrong time.
    const placed = new Date(String(data.placed_at ?? "")).toLocaleString(lang === "hi" ? "hi-IN" : "en-IN", {
      timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
    });
    if (statusKey === "CANCELLED" || statusKey === "DELIVERED") {
      if (lang === "hi") return `आपका ऑर्डर ${orderId} (${restaurant}, ₹${total}) ${status}। यह ऑर्डर ${placed} को हुआ था।`;
      if (lang === "hinglish") return `Aapka order ${orderId} (${restaurant}, ₹${total}) ${status}. Ye order ${placed} ko hua tha.`;
      return `Your order ${orderId} from ${restaurant} (₹${total}) was ${status}. You placed it on ${placed}.`;
    }
    if (lang === "hi") {
      return `आपका ऑर्डर ${orderId} (${restaurant}, ₹${total}) अभी ${status}। यह ${placed} को हुआ था, और ${address} तक का अनुमान लगभग ${eta} मिनट का था।`;
    }
    if (lang === "hinglish") {
      return `Aapka order ${orderId} (${restaurant}, ₹${total}) abhi ${status}. Ye ${placed} ko hua tha, aur ${address} tak ka estimate lagbhag ${eta} minute tha.`;
    }
    return `Your order ${orderId} from ${restaurant} (₹${total}) is ${status}. You placed it on ${placed}, and the estimate to ${address} was about ${eta} minutes.`;
  }

  if (match.tool === "view_cart") {
    if (isError) {
      return String(
        data.message ??
          (lang === "hi"
            ? "अभी कार्ट नहीं खुल पाया।"
            : lang === "hinglish"
              ? "Abhi cart nahi khul paaya."
              : "Could not load your cart right now.")
      );
    }

    const items = Array.isArray(data.items) ? (data.items as ItemLike[]) : [];
    if (items.length === 0 || Number(data.item_count ?? 0) === 0) {
      if (lang === "hi") {
        return "आपका कार्ट खाली है। शुरू करने के लिए कोई डिश खोजें या मेन्यू से कुछ जोड़ें।";
      }
      if (lang === "hinglish") {
        return "Aapka cart khaali hai. Shuru karne ke liye koi dish search karein ya menu se add karein.";
      }
      return "Your cart is empty. Search for a dish or browse a menu to add something.";
    }

    const restaurantObj = (data.restaurant && typeof data.restaurant === "object"
      ? data.restaurant
      : {}) as Record<string, unknown>;
    const restaurant = String(restaurantObj.name ?? "");
    const itemText = formatItems(items);
    const total = Number(data.total_amount ?? 0);
    const eta = Number(data.eta_minutes ?? 0);
    const address = String(data.delivery_address ?? "");
    const warnings = userFacingWarnings(data, lang);
    const warningText = warnings.length > 0 ? ` ${warnings.join(" ")}` : "";

    if (lang === "hi") {
      return `आपके कार्ट में ${restaurant} से: ${itemText}। कुल ₹${total}, लगभग ${eta} मिनट में ${address} पर।${warningText}`;
    }
    if (lang === "hinglish") {
      return `Aapke cart mein ${restaurant} se: ${itemText}. Total ₹${total}, lagbhag ${eta} minute mein ${address} par.${warningText}`;
    }
    return `In your cart from ${restaurant}: ${itemText}. Total: ₹${total}, about ${eta} minutes to ${address}.${warningText}`;
  }

  // preview_order
  if (isError) {
    const fallback =
      lang === "hi"
        ? "अभी ऑर्डर का सारांश नहीं बन पाया।"
        : lang === "hinglish"
          ? "Abhi order summary nahi ban paayi."
          : "Could not prepare your order summary right now.";
    return String(data.message ?? fallback);
  }

  const items = Array.isArray(data.items) ? (data.items as ItemLike[]) : [];
  const restaurantObj = (data.restaurant && typeof data.restaurant === "object"
    ? data.restaurant
    : {}) as Record<string, unknown>;
  const restaurant = String(restaurantObj.name ?? "");
  const itemText = formatItems(items);
  const total = Number(data.total_amount ?? 0);
  const eta = Number(data.eta_minutes ?? 0);
  const address = String(data.delivery_address ?? "");
  const warnings = userFacingWarnings(data, lang);

  const lines =
    lang === "hi"
      ? [
          `${restaurant} से आपका ऑर्डर सारांश: ${itemText}।`,
          `कुल: ₹${total}। पता: ${address}। समय: लगभग ${eta} मिनट।`,
          ...warnings,
          "क्या मैं यह ऑर्डर कर दूँ?",
        ]
      : lang === "hinglish"
        ? [
            `${restaurant} se aapka order summary: ${itemText}.`,
            `Total: ₹${total}. Address: ${address}. Time: lagbhag ${eta} minute.`,
            ...warnings,
            "Kya main ye order place kar doon?",
          ]
        : [
            `Here is your order summary from ${restaurant}: ${itemText}.`,
            `Total: ₹${total}. Delivery to: ${address}. Estimated time: about ${eta} minutes.`,
            ...warnings,
            "Would you like me to place this order?",
          ];

  return lines.join(" ");
}
