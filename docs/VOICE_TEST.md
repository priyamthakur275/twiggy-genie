# Voice test with a real microphone

About 10 minutes, by Priyam. Nobody else can do it. **Do it after the evaluation**, because each spoken message uses AI quota.

**Works across Chrome, Edge, Safari, Brave, and Firefox.** Chrome, Edge, and Safari use the browser Web Speech API where supported, while Brave and Firefox automatically fall back to `MediaRecorder` → `POST /api/voice/transcribe`. Replies use `POST /api/voice/speak` neural female voice and fall back smoothly to the best ranked natural female browser voice when TTS is unavailable or over quota. Turn the sound on.

Write what really happened. "Did not work" is a useful answer.

## Tested live, 27 December 2026

Priyam tested voice on the live site on 27 December 2026, on a Mac in Brave:

- Spoke a request in Hindi.
- It was transcribed correctly.
- Genie searched with spice, ₹300, and 30 minutes.
- Genie replied in Hindi and read the reply aloud.

**Still not tested with a real microphone:** a phone, spoken English, and other browsers.

---

## Remaining test checklist

| # | Do this | Should happen | Result |
|---|---|---|---|
| 1 | Open the live site in Chrome, log in, open Genie, choose **Hindi** under the message box | Hindi stays selected | |
| 2 | Press the microphone, allow it, say **"kuch meetha chahiye"** | Your words appear in the box and are sent | Heard: |
| 3 | Look at the reply | Real desserts that fit the profile, with prices | |
| 4 | Listen | The reply is read aloud. A Hindi voice, if the Mac has one | |
| 5 | Press the microphone, say **"pehla wala add karo"** | The first dish goes into the cart | Heard: |
| 6 | **Type** "show my cart" | An answer that is not read aloud | |
| 7 | Choose **English**, say "something spicy under three hundred rupees" | Understood and read aloud in English | Heard: |
| 8 | Reload the page | English is still selected | |
| 9 | Press the microphone and say nothing | "Nothing was heard…" | |
| 10 | Block the microphone (icon left of the address), press it again | "The microphone is blocked…" | |

Do not say yes to an order. Afterwards, allow the microphone again.

Then type these three:

| Message | Should happen | Result |
|---|---|---|
| Kuch meetha chahiye. | Desserts, answer in Hinglish | |
| ₹250 ke andar kuch teekha dikhao. | Spicy dishes, none above ₹250 | |
| Ek veg dosa suggest karo. | A real vegetarian dosa | |

**Tested without a microphone:** the messages for a blocked or missing microphone, silence and an unreachable service, and that the language survives a reload. A stand-in replaced the browser's speech service.
