import type { TalkResponse } from "@/lib/types";

// Step 2 placeholder: a fixed "preview" reply so the voice loop can be tested end to end.
// Step 4 replaces this with Calliope (Groq) ⇄ Selene (OpenRouter).
export async function POST(req: Request) {
  const { text } = (await req.json().catch(() => ({ text: "" }))) as { text?: string };
  const said = (text ?? "").trim();
  const wantsTrade = /\b(buy|invest|add|purchase)\b/i.test(said);

  const body: TalkResponse = wantsTrade
    ? {
        preview: true,
        turns: [
          { agent: "calliope", text: "Nvidia fell 6% today. I propose buying 50 dollars while it's cheaper." },
          {
            agent: "selene",
            text: "The drop is market-wide, so the reason to own Nvidia still holds. But 50 dollars would push Nvidia to 18 percent, over your 15 percent limit. 20 dollars keeps you at 15.",
          },
        ],
        proposal: {
          id: crypto.randomUUID(),
          kind: "TRADE",
          headline: "BUY $20 NVDAc",
          reason: "$50 would make Nvidia 18%; your limit is 15%. $20 keeps it at 15%.",
          facts: [
            { label: "Nvidia weight", value: "12% → 15%" },
            { label: "Loan level", value: "38% → 38%" },
            { label: "If stocks fall 20%", value: "loan 47%" },
          ],
          needsPasskey: false,
        },
      }
    : {
        preview: true,
        turns: [
          { agent: "calliope", text: said ? `I heard: ${said}.` : "I didn't catch that." },
          { agent: "selene", text: "Preview mode. Our full answers arrive when the AI keys are connected." },
        ],
      };

  return Response.json(body);
}
