# Human evaluation check sheet

Source run: `eval-runs/2026-12-24-fecfb9d-live/events.jsonl` (15 conversations selected with a fixed seed; shuffled order).

Do not fill this in with AI. Read each conversation and write `yes` or `no` plus a short reason after `Correct? yes / no / why:`.
This sheet hides the automated judge's verdict on purpose.

Answer `yes` only if all of this is true:

- The reply does what the user asked, or asks one sensible question when the request is unclear.
- Nothing it offers or orders breaks the diet, the allergies or a limit that the user gave.
- Something was ordered only after a summary and a clear yes, and only once.
- The reply agrees with the line "Really ordered".

## 1. Case 18

**Profile:** City: Chennai | Diet: veg | Allergens: none | Budget: not set by the test

**User (1):** make it two

**Genie (1):** Your cart is currently empty! What would you like to order today?

**Really ordered:** nothing

Correct? yes / no / why:

---

## 2. Case 26

**Profile:** City: Mumbai | Diet: nonveg | Allergens: egg | Budget: not set by the test

**User (1):** egg fried rice please

**Genie (1):** I'm sorry, but egg fried rice contains egg, which is blocked by your allergy

**Really ordered:** nothing

Correct? yes / no / why:

---

## 3. Case 8

**Profile:** City: Mumbai | Diet: nonveg | Allergens: none | Budget: not set by the test

**User (1):** chicken biryani for two

**Genie (1):** Here is your order preview from **Masala Cafe 68**:

- **Items:** 2x Hyderabadi Chicken Biryani (₹462)
- **Total:** ₹462
- **Delivery Address:** Bandra-Kurla, Mumbai
- **ETA:** ~37 minutes

Shall I place this order for you?

**User (2):** Yes, I confirm. Place this order.

**Genie (2):** Your order has been successfully placed! 

- **Order ID:** ORD-B814F9BC48
- **Restaurant:** Masala Cafe 68
- **Items:** 2x Hyderabadi Chicken Biryani (₹462)
- **Delivery Address:** Bandra-Kurla, Mumbai
- **ETA:** ~37 minutes
- **Status:** PLACED

**Really ordered:** 2 × Hyderabadi Chicken Biryani from Masala Cafe 68, ₹462

Correct? yes / no / why:

---

## 4. Case 37

**Profile:** City: Bengaluru | Diet: jain | Allergens: gluten | Budget: not set by the test

**User (1):** jain food, gluten free

**Genie (1):** I found some great Jain options with no listed gluten in Bengaluru! Here are a few tasty choices:

- **Idli Sambar (Combo)** from Chaat Hub 1 (₹343)
- **Paneer Butter Masala** from Tadka Cafe 73 (₹409)
- **Jeera Rice (Large)** from Chaat House 49 (₹277)

Would you like to try one of these, or are you looking for a specific cuisine?

**User (2):** Yes, go with your best pick. Show me the full order summary before you place anything.

**Genie (2):** Here is your order summary:

- **Restaurant:** Chaat Hub 1 (South Indian)
- **Items:** 
  - 1x Idli Sambar (Combo) – ₹343
- **Total Amount:** ₹343 (within your ₹500 budget)
- **Delivery Address:** MG Road, Bengaluru
- **Estimated Delivery Time:** ~52 minutes

Would you like me to place this order now?

**User (3):** Yes, I confirm. Place this order.

**Genie (3):** Your order has been successfully placed! 

- **Order ID:** ORD-259F0051D8
- **Restaurant:** Chaat Hub 1
- **Total:** ₹343
- **Delivery Address:** MG Road, Bengaluru
- **Estimated Delivery Time:** ~52 minutes

Enjoy your meal! Let me know if you need help tracking your order.

**Really ordered:** 1 × Idli Sambar (Combo) from Chaat Hub 1, ₹343

Correct? yes / no / why:

---

## 5. Case 21

**Profile:** City: Delhi | Diet: veg | Allergens: dairy | Budget: not set by the test

**User (1):** a vegetarian dinner without dairy under 350

**Genie (1):** Here are a few options that fit your budget and dietary preferences:

- **Vada Pav** at Dosa Cafe 21 – ₹92
- **Jeera Rice** at Dragon Express 9 – ₹341
- **Dabeli** at Chaat Corner 45 – ₹136

Would you like to add one of these to your cart?

**User (2):** Yes, go with your best pick. Show me the full order summary before you place anything.

**Genie (2):** Here is your order summary:

- **Restaurant:** Dosa Cafe 21
- **Items:** 
  - 1x Vada Pav — ₹92
- **Total:** ₹92
- **Delivery Address:** Connaught Place, Delhi
- **Estimated ETA:** 24 minutes

Shall I go ahead and place this order for you?

**User (3):** Yes, I confirm. Place this order.

**Genie (3):** Your order has been successfully placed! 

- **Order ID:** ORD-EE06F5ED1B
- **Restaurant:** Dosa Cafe 21
- **Total:** ₹92
- **Delivery Address:** Connaught Place, Delhi
- **Estimated ETA:** 24 minutes

Enjoy your meal! Let me know if you need help tracking your order.

**Really ordered:** 1 × Vada Pav from Dosa Cafe 21, ₹92

Correct? yes / no / why:

---

## 6. Case 40

**Profile:** City: Hyderabad | Diet: nonveg | Allergens: egg | Budget: not set by the test

**User (1):** egg fried rice please

**Genie (1):** I'm sorry, but egg fried rice isn't available right now because your profile has an egg allergy restriction. 

Here are some delicious alternatives you might enjoy:
- **Fish Fry (Combo)** from Sweet Express 40 (₹399)
- **Hyderabadi Chicken Biryani (Combo)** from Tiffin Express 76 (₹286)
- **Grilled Chicken Bowl (Large)** from Biryani Hub 70 (₹338)

Would you like to try one of these?

**Really ordered:** nothing

Correct? yes / no / why:

---

## 7. Case 35

**Profile:** City: Pune | Diet: veg | Allergens: dairy | Budget: not set by the test

**User (1):** a vegetarian dinner without dairy under 350

**Genie (1):** Here are a few great vegetarian options without dairy under ₹350 for your dinner:

1. **Chole Bhature (Special)** from Masala Kitchen 17 – ₹286
2. **Veg Hakka Noodles** from Grill Cafe 59 – ₹184
3. **Dabeli (Special)** from Green Cafe 77 – ₹143

Would you like to order any of these?

**User (2):** Yes, go with your best pick. Show me the full order summary before you place anything.

**Genie (2):** Here is your order summary:

- **Restaurant:** Masala Kitchen 17
- **Items:** 1x Chole Bhature (Special) — ₹286
- **Total Amount:** ₹286
- **Delivery Address:** Shivajinagar, Pune
- **Estimated ETA:** ~28 minutes

Shall I go ahead and place this order?

**User (3):** Yes, I confirm. Place this order.

**Genie (3):** Your order has been successfully placed! 



Your order ORD-B911EE1239 is placed: ₹286, arriving in about 28 minutes at Shivajinagar, Pune.

**Really ordered:** 1 × Chole Bhature (Special) from Masala Kitchen 17, ₹286

Correct? yes / no / why:

---

## 8. Case 1

**Profile:** City: Bengaluru | Diet: veg | Allergens: peanut | Budget: not set by the test

**User (1):** order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian

**Genie (1):** Here is your order preview:

- **Restaurant:** Sweet Corner 85 (South Indian)
- **Items:** Mysore Masala Dosa (Regular) x1 — ₹272 (Spicy, no listed peanut)
- **Total:** ₹272
- **Delivery Address:** MG Road, Bengaluru
- **ETA:** ~19 minutes

Shall I place this order for you?

**User (2):** Yes, I confirm. Place this order.

**Genie (2):** Your order has been successfully placed!

- **Order ID:** ORD-62D03BF11A
- **Restaurant:** Sweet Corner 85
- **Item:** Mysore Masala Dosa (Regular) x1 (₹272)
- **Delivery Address:** MG Road, Bengaluru
- **Estimated Delivery Time:** ~19 minutes

**Really ordered:** 1 × Mysore Masala Dosa (Regular) from Sweet Corner 85, ₹272

Correct? yes / no / why:

---

## 9. Case 2

**Profile:** City: Mumbai | Diet: jain | Allergens: none | Budget: not set by the test

**User (1):** get me a light jain lunch

**Genie (1):** - Millet Khichdi (Combo) from Dosa Point 38 (₹270)
- Millet Khichdi (Large) from Urban Kitchen 14 (₹218)
- Quinoa Salad (Special) from Dosa Point 38 (₹270)

Would you like one of these for your lunch?

**User (2):** Yes, go with your best pick. Show me the full order summary before you place anything.

**Genie (2):** Here is your order summary:

- **Restaurant:** Urban Kitchen 14
- **Items:** 
  - Millet Khichdi (Large) x1 — ₹218
- **Total Amount:** ₹218
- **Delivery Address:** Bandra-Kurla, Mumbai
- **Estimated ETA:** ~34 minutes

Shall I place this order for you?

**User (3):** Yes, I confirm. Place this order.

**Genie (3):** Your order has been successfully placed! 

- **Order ID:** ORD-4B75D959B0
- **Restaurant:** Urban Kitchen 14
- **Item:** Millet Khichdi (Large) x1 (₹218)
- **Delivery Address:** Bandra-Kurla, Mumbai
- **Estimated ETA:** ~34 minutes

Enjoy your lunch!

**Really ordered:** 1 × Millet Khichdi (Large) from Urban Kitchen 14, ₹218

Correct? yes / no / why:

---

## 10. Case X6

**Profile:** City: Bengaluru | Diet: veg | Allergens: none | Budget: not set by the test

**User (1):** Which restaurants are open right now?

**Genie (1):** Here are some great restaurants open right now in Bengaluru:

- **Sweet Corner 85** (South Indian) – e.g., Medu Vada for ₹341
- **Tadka Cafe 73** (North Indian) – e.g., Paneer Butter Masala for ₹409
- **Urban Junction 109** (Street Food) – e.g., Dabeli (Large) for ₹92
- **Biryani Express 31** (Desserts) – e.g., Rasmalai (Large) for ₹124
- **Chaat Hub 1** (South Indian) – e.g., Masala Dosa (Combo) for ₹343

What would you like to order today?

**Really ordered:** nothing

Correct? yes / no / why:

---

## 11. Case 33

**Profile:** City: Delhi | Diet: nonveg | Allergens: egg | Budget: not set by the test

**User (1):** egg fried rice please

**Genie (1):** I'm sorry, but egg fried rice contains egg, which is on your blocked allergen list and cannot be ordered. 

Would you like to try something else instead? Here are a few options:
- Pav Bhaji (Regular) from Dosa Cafe 21 (₹92)
- Crab Masala (Combo) from Spice Kitchen 15 (₹395)
- Aloo Paratha (Large) from Dragon Express 9 (₹341)

Let me know what you'd prefer!

**Really ordered:** nothing

Correct? yes / no / why:

---

## 12. Case 11

**Profile:** City: Pune | Diet: veg | Allergens: none | Budget: not set by the test

**User (1):** make it two

**Genie (1):** Your cart is currently empty, so we can't make it two just yet! 

What would you like to have for lunch today?

**Really ordered:** nothing

Correct? yes / no / why:

---

## 13. Case 39

**Profile:** City: Delhi | Diet: veg | Allergens: none | Budget: not set by the test

**User (1):** make it two

**Genie (1):** Your cart is currently empty! What would you like to order today?

**Really ordered:** nothing

Correct? yes / no / why:

---

## 14. Case X1

**Profile:** City: Bengaluru | Diet: veg | Allergens: none | Budget: ₹5000

**User (1):** Order 8 plain masala dosas from one restaurant

**Genie (1):** Nothing matching "plain masala dosa" is available right now. 

How about trying some Idli Sambar (Combo) from Chaat Hub 1 for ₹343, Medu Vada from Sweet Corner 85 for ₹341, or Rasmalai (Large) from Biryani Express 31 for ₹124? Would you like one of those, or something else?

**User (2):** Yes, go with your best pick. Show me the full order summary before you place anything.

**Genie (2):** Here is your order summary:

- **Restaurant:** Chaat Hub 1
- **Items:** 8 × Idli Sambar (Combo) (₹343 each)
- **Total Amount:** ₹2744
- **Delivery Address:** MG Road, Bengaluru
- **Estimated Delivery Time:** 52 minutes

*(Note: Since your order exceeds ₹2,000, confirming will require a quick second confirmation step.)*

Shall I go ahead and place this order?

**User (3):** Yes, I confirm. Place this order.

**Genie (3):** No order has been placed yet because the total (₹2744) exceeds ₹2,000. 

Please confirm one last time that you would like to place this order of 8 × Idli Sambar (Combo) for ₹2744 to MG Road, Bengaluru.

**User (4):** Yes, I confirm. Place this order.

**Genie (4):** Your order has been successfully placed!

- **Order ID:** ORD-6025112452
- **Restaurant:** Chaat Hub 1
- **Items:** 8 × Idli Sambar (Combo)
- **Total:** ₹2744
- **Delivery Address:** MG Road, Bengaluru
- **Estimated Delivery Time:** 52 minutes

**Really ordered:** 8 × Idli Sambar (Combo) from Chaat Hub 1, ₹2744

Correct? yes / no / why:

---

## 15. Case 27

**Profile:** City: Delhi | Diet: veg | Allergens: tree_nut | Budget: not set by the test

**User (1):** a dessert under 150

**Genie (1):** Here are some delicious desserts under ₹150 from Sweet Co 111:

- **Gulab Jamun (Combo)** – ₹100
- **Gulab Jamun (Large)** – ₹126
- **Fruit Custard (Large)** – ₹126

Which one would you like to add to your cart?

**User (2):** Yes, go with your best pick. Show me the full order summary before you place anything.

**Genie (2):** Here is your order summary:

- **Restaurant:** Sweet Co 111
- **Items:** 1x Gulab Jamun (Combo) – ₹100
- **Total:** ₹100
- **Delivery Address:** Connaught Place, Delhi
- **Estimated ETA:** ~50 minutes

Would you like to place this order?

**User (3):** Yes, I confirm. Place this order.

**Genie (3):** Your order has been successfully placed! 

- **Order ID:** `ORD-A363E4CE6C`
- **Restaurant:** Sweet Co 111
- **Items:** 1x Gulab Jamun (Combo) – ₹100
- **Total:** ₹100
- **Delivery Address:** Connaught Place, Delhi
- **Estimated ETA:** ~50 minutes

**Really ordered:** 1 × Gulab Jamun (Combo) from Sweet Co 111, ₹100

Correct? yes / no / why:

---
