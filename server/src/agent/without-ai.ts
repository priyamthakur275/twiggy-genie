import { ORDER_PENDING_TEXT } from "@twiggy/shared";
import type { DbClient } from "../db/index.js";
import { foodWordsIn } from "../commerce/restaurants.js";

/**
 * What Genie can still do when every AI model is busy or out of quota. These are plain
 * rules, and the reply always says so. They read a message only to search or to track.
 * They never add to the cart and never place an order.
 */
export interface PlainStep {
  tool: "search_restaurants" | "track_order";
  args: Record<string, unknown>;
}

const isHindi = (text: string) => /[\u0900-\u097F]/.test(text);

/** A plain yes, with nothing else in the message to read. */
export const isYes = (text: string) =>
  /^\s*(yes|yeah|yep|ok(ay)?|sure|confirm|haan?|ji|हाँ|हां|जी)?[\s,.!]*(please\s+)?((place|confirm)( (the|my|this))? order|order (it|kar ?do)|ऑर्डर कर ?दो|kar ?do|go ahead)?[\s.!]*$/i.test(text) && /\p{L}/u.test(text);

export async function plainStepFor(db: DbClient, message: string): Promise<PlainStep | null> {
  const text = message.toLowerCase();
  if (/\b(track|where)\b.*\border\b|\border\b.*\b(status|kahan|kahaan)\b/.test(text)) return { tool: "track_order", args: {} };

  // "No peanuts" names what to avoid. The saved allergies are applied by the server anyway.
  const wanted = text.replace(/\b(no|not|without|avoid|bina)\s+\S+/g, " ");
  const price = wanted.match(/(?:under|below|within|less than|up ?to|max|₹|rs\.?)\s*₹?\s*(\d{2,5})(?!\s*min)|(\d{2,5})\s*(?:₹|rupees?|rs\b|ke andar|के अंदर|से कम)/);
  const minutes = wanted.match(/(\d{1,3})\s*(?:min|मिनट)/);
  const food = await foodWordsIn(db, wanted);
  const args = {
    ...(food.length > 0 && { query: food.join(" ") }),
    ...(price && { max_price: Number(price[1] ?? price[2]) }),
    ...(minutes && { max_eta_minutes: Number(minutes[1]) }),
    ...(/spicy|teekha|tikha|तीखा/.test(wanted) && { spice_min: 3 }),
  };
  return Object.keys(args).length > 0 ? { tool: "search_restaurants", args } : null;
}

type Found = { total?: number; empty_reason?: string | null; alternatives?: unknown[] };

export function plainSearchReply(message: string, found: Found): string {
  const hindi = isHindi(message);
  const intro = hindi ? "मेरा AI अभी व्यस्त है, इसलिए मैंने सीधी खोज की।" : "My AI is busy right now, so I ran a plain search.";
  if (found.total) {
    return `${intro} ${hindi ? "ये आपके खान-पान और एलर्जी के हिसाब से ठीक हैं:" : "These fit your diet and allergies:"}`;
  }
  if (!found.alternatives?.length) return `${intro} ${found.empty_reason ?? ""}`.trim();
  return `${intro} ${hindi ? "वह डिश अभी नहीं मिल रही। इनमें से कुछ देखिए:" : `${found.empty_reason ?? ""} You can have these instead:`}`;
}

/** The button under an order summary is a clear yes, so placing the order needs no AI. */
export function placedReply(result: Record<string, unknown>, isError: boolean, hindi: boolean): string {
  if (isError) return `${hindi ? "ऑर्डर नहीं हुआ।" : "Nothing was ordered."} ${result.message ?? ""}`.trim();
  if (!result.placed) {
    const warnings = Array.isArray(result.warnings) ? result.warnings.join(" ") : "";
    return hindi
      ? `अभी कुछ ऑर्डर नहीं हुआ है। कुल ₹${result.total_amount} है। पक्का हो तो एक बार और बटन दबाइए।`
      : `Nothing is ordered yet. ${warnings} If you are sure, press the button once more.`.replace(/ +/g, " ");
  }
  const order = result.order as { order_id: string; total_amount: number; eta_minutes: number; delivery_address: string };
  return hindi
    ? `आपका ऑर्डर हो गया। ऑर्डर ${order.order_id}, कुल ₹${order.total_amount}, लगभग ${order.eta_minutes} मिनट में ${order.delivery_address} पर पहुँचेगा।`
    : `Your order ${order.order_id} is placed: ₹${order.total_amount}, arriving in about ${order.eta_minutes} minutes at ${order.delivery_address}.`;
}

/** Nobody knows yet whether there is an order. */
export const pendingReply = (hindi: boolean) =>
  hindi
    ? "मैं पता नहीं कर पाया कि यह ऑर्डर हुआ या नहीं, इसलिए इसकी पुष्टि अभी बाकी है। दोबारा ऑर्डर करने से पहले Orders पेज देखिए।"
    : ORDER_PENDING_TEXT;

export const cancelledReply = (orderId: string, hindi: boolean) =>
  hindi ? `आपका ऑर्डर ${orderId} रद्द हो गया है।` : `Your order ${orderId} was cancelled.`;

/** An order from before this message. It says when it was placed, so it never sounds like a new one. */
export function earlierOrderReply(order: { order_id: string; total_amount: number; status: string; placed_at: Date }, hindi: boolean): string {
  const intro = hindi ? "इस मैसेज से कुछ ऑर्डर नहीं हुआ।" : "This message did not order anything.";
  if (order.status === "CANCELLED") return `${intro} ${cancelledReply(order.order_id, hindi)}`;
  const when = order.placed_at.toLocaleString(hindi ? "hi-IN" : "en-IN", {
    timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  });
  return hindi
    ? `${intro} आपका ऑर्डर ${order.order_id}, कुल ₹${order.total_amount}, ${when} को हुआ था।`
    : `${intro} Your order ${order.order_id}, ₹${order.total_amount}, was placed on ${when}.`;
}

export { isHindi };
