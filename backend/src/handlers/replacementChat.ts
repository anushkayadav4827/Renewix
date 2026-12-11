import Groq from 'groq-sdk';
import { z } from 'zod';
import { HttpRequest, HttpResponse, ok, validationError, internalError } from '../lib/responses';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY || '',
});

const MODEL_ID = process.env.GROQ_MODEL_ID || 'openai/gpt-oss-120b';

export type PriceTier = 'below' | 'same' | 'above';

export interface ReplacementOption {
  tier: PriceTier;
  tierLabel: string;
  name: string;
  brand: string;
  priceINR: number;
  netAfterExchangeINR: number;
  bestFor: string;
  keySpecs: string[];
  whyPickThis: string;
  amazonUrl: string;
  flipkartUrl: string;
}

const RecommendationItemSchema = z.object({
  tier: z.enum(['below', 'same', 'above']),
  tierLabel: z.string(),
  name: z.string().min(2),
  brand: z.string().min(1),
  priceINR: z.number().positive(),
  bestFor: z.string().min(2),
  keySpecs: z.array(z.string()).min(2).max(5),
  whyPickThis: z.string().min(5),
});

const RecommendationsPayloadSchema = z.object({
  introMessage: z.string().min(5),
  options: z.array(RecommendationItemSchema).length(3),
});

const ChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(16000),
});

const RequestSchema = z.object({
  action: z.enum(['recommend', 'chat']).default('chat'),
  deviceId: z.string().nullish(),
  brand: z.string().nullish(),
  model: z.string().nullish(),
  currentPriceINR: z.number().nonnegative().nullish(),
  repairCostINR: z.number().nonnegative().nullish(),
  exchangeValueINR: z.number().nonnegative().nullish(),
  issueLabel: z.string().nullish(),
  score: z.number().nullish(),
  comparison: z.string().nullish(),
  focusPreference: z.string().nullish(),
  messages: z.array(ChatMessageSchema).nullish(),
  currentOptions: z.array(z.any()).nullish(),
});

function formatDeviceName(brand?: string | null, model?: string | null, deviceId?: string | null): string {
  const b = (brand || '').trim();
  const m = (model || '').trim();
  if ((!b || b.toLowerCase() === 'your') && (!m || m.toLowerCase() === 'device')) {
    return `your ${(deviceId || 'smartphone').toLowerCase()}`;
  }
  return `${b} ${m}`.trim();
}

function buildStoreLinks(name: string) {
  const q = encodeURIComponent(name);
  return {
    amazonUrl: `https://www.amazon.in/s?k=${q}`,
    flipkartUrl: `https://www.flipkart.com/search?q=${q}`,
  };
}

function getDefaultBasePrice(deviceId: string): number {
  const map: Record<string, number> = {
    smartphone: 27999,
    laptop: 54999,
    tablet: 29999,
    headphones: 4999,
    smartwatch: 7999,
    television: 34999,
    camera: 49999,
  };
  return map[deviceId.toLowerCase()] || 27999;
}

function extractRequestedBudgetINR(text: string): number | null {
  const normalized = text.toLowerCase().replace(/,/g, '');
  // Match patterns like "50k", "50 k", "50 thousand", "50 thousnad", "around 50000", "₹45000"
  const kMatch = normalized.match(/(\d+(?:\.\d+)?)\s*(?:k|thousand|thousnad|thousnd|grand)\b/);
  if (kMatch) {
    const val = parseFloat(kMatch[1]);
    if (!Number.isNaN(val) && val > 0 && val < 500) {
      return Math.round(val * 1000);
    }
  }
  const numMatch = normalized.match(/(?:rs\.?|inr|₹|under|around|budget|range|for|at)\s*(\d{4,6})\b/);
  if (numMatch) {
    const val = parseInt(numMatch[1], 10);
    if (!Number.isNaN(val) && val >= 5000) return val;
  }
  return null;
}

function getFallbackRecommendations(
  deviceId: string,
  deviceLabel: string,
  basePrice: number,
  exchangeValue: number,
  focus: string
): { introMessage: string; options: ReplacementOption[] } {
  const id = deviceId.toLowerCase();
  const focusNote = focus && focus !== 'balanced' ? ` tuned for ${focus.replace('_', ' ')}` : '';

  const buildOption = (
    tier: PriceTier,
    tierLabel: string,
    name: string,
    optBrand: string,
    priceINR: number,
    bestFor: string,
    keySpecs: string[],
    whyPickThis: string
  ): ReplacementOption => ({
    tier,
    tierLabel,
    name,
    brand: optBrand,
    priceINR,
    netAfterExchangeINR: Math.max(priceINR - exchangeValue, 999),
    bestFor,
    keySpecs,
    whyPickThis,
    ...buildStoreLinks(name),
  });

  if (id === 'laptop') {
    const belowPrice = Math.max(32990, Math.round((basePrice * 0.75) / 500) * 500);
    const samePrice = Math.max(44990, Math.round(basePrice / 500) * 500);
    const abovePrice = Math.max(64990, Math.round((basePrice * 1.32) / 500) * 500);
    return {
      introMessage: `Here are 3 current laptop picks compared to ${deviceLabel} (~₹${basePrice.toLocaleString()})${focusNote}, sorted below, within, and above your current price bracket:`,
      options: [
        buildOption(
          'below',
          'Below Your Price Range',
          'ASUS Vivobook 15 (16GB / 512GB SSD)',
          'ASUS',
          belowPrice,
          'Budget productivity & cash savings',
          ['Intel Core i5 / Ryzen 5', '15.6" FHD Anti-Glare', '16GB RAM + 512GB NVMe', 'Lightweight chassis'],
          `Saves ~₹${Math.max(0, basePrice - belowPrice).toLocaleString()} upfront while handling everyday work and browsing smoothly.`
        ),
        buildOption(
          'same',
          'Same Price Range',
          'Lenovo IdeaPad Slim 5 (Intel Core Ultra)',
          'Lenovo',
          samePrice,
          'Direct upgrade in your budget',
          ['All-metal slim build', '100% sRGB IPS / OLED display', 'All-day battery + USB-C PD', 'Upgraded thermals'],
          `Matches your budget directly while restoring warranty and noticeably improving display quality and battery life.`
        ),
        buildOption(
          'above',
          'Above Your Price Range',
          'Apple MacBook Air M3 (16GB Unified)',
          'Apple',
          abovePrice,
          'Multi-year speed & peak resale value',
          ['Fanless Apple Silicon M3', 'Up to 18 hr battery life', 'Liquid Retina Display', '5+ yrs macOS longevity'],
          `Higher upfront spend, but delivers silent performance and the strongest 3-year resale retention in India.`
        ),
      ],
    };
  }

  let belowName = 'Nothing CMF Phone 1 / Moto G85 5G';
  let belowBrand = 'Nothing / Motorola';
  let belowSpecs = ['120Hz AMOLED Display', '5000mAh Battery', 'Clean Near-Stock Android', '50MP OIS Camera'];

  let sameName = 'OnePlus Nord 4 5G / Nothing Phone (3a)';
  let sameBrand = 'OnePlus / Nothing';
  let sameSpecs = ['Snapdragon 7+ Gen 3 / 7s Gen 3', '120Hz 1.5K AMOLED', '5500mAh + Fast Charging', '4 Years OS Updates'];

  let aboveName = 'OnePlus 13R 5G / Samsung Galaxy S24 FE';
  let aboveBrand = 'OnePlus / Samsung';
  let aboveSpecs = ['Snapdragon 8 Gen 3 / Flagship SoC', '50MP Telephoto + OIS Camera', 'LTPO AMOLED + Gorilla Glass', 'Long-Term Flagship Updates'];

  if (basePrice >= 48000) {
    belowName = 'OnePlus 13R 5G (12GB / 256GB)';
    belowBrand = 'OnePlus';
    belowSpecs = ['Snapdragon 8 Gen 3', '6000mAh Battery + 80W Charge', '120Hz ProXDR AMOLED', '50MP Triple Camera'];

    sameName = 'OnePlus 13 5G / Samsung Galaxy S24 5G';
    sameBrand = 'OnePlus / Samsung';
    sameSpecs = ['Flagship SoC + 5–7 Yrs Updates', 'IP68 Water & Dust Resistance', 'Flagship Telephoto + OIS', 'Strong Indian Resale Value'];

    aboveName = 'Apple iPhone 16 / Samsung Galaxy S25';
    aboveBrand = 'Apple / Samsung';
    aboveSpecs = ['Latest Flagship Silicon', 'Pro-Grade Video & Stabilization', 'Compact Premium Build + IP68', 'Best 3-Year Exchange Retention'];
  } else if (basePrice <= 18000) {
    belowName = 'Redmi 14C / Moto G64 5G';
    belowBrand = 'Xiaomi / Motorola';
    belowSpecs = ['6000mAh / 5000mAh Battery', '120Hz FHD+ Display', '50MP OIS Camera', 'Fast Charger In-Box'];

    sameName = 'iQOO Z9 5G / CMF Phone 1';
    sameBrand = 'iQOO / Nothing';
    sameSpecs = ['120Hz Bright AMOLED', 'Dimensity 7200/7300 5G', 'Sony 50MP Sensor', 'Smooth Gaming & Daily UI'];

    aboveName = 'OnePlus Nord CE4 / Nothing Phone (2a) Plus';
    aboveBrand = 'OnePlus / Nothing';
    aboveSpecs = ['100W SUPERVOOC / Fast Charge', 'Snapdragon 7 Gen 3', 'Dual 50MP Camera Setup', '3+ Years Android Updates'];
  }

  const belowPrice = Math.max(10999, Math.round((basePrice * 0.72) / 500) * 500 - 1);
  const samePrice = Math.max(14999, Math.round(basePrice / 500) * 500 - 1);
  const abovePrice = Math.max(22999, Math.round((basePrice * 1.35) / 500) * 500 - 1);

  return {
    introMessage: `Here are 3 current smartphone picks compared to ${deviceLabel} (~₹${basePrice.toLocaleString()})${focusNote} — a budget saver below your range, a direct match in the same bracket, and a step-up option above it:`,
    options: [
      buildOption(
        'below',
        'Below Your Price Range',
        belowName,
        belowBrand,
        belowPrice,
        'Best value & cash savings',
        belowSpecs,
        `Keeps your upgrade ~₹${Math.max(0, basePrice - belowPrice).toLocaleString()} cheaper upfront while upgrading battery life and 5G reliability.`
      ),
      buildOption(
        'same',
        'Same Price Range',
        sameName,
        sameBrand,
        samePrice,
        'Balanced upgrade in your current budget',
        sameSpecs,
        `Matches your target bracket directly with a fresh 1-year warranty, full battery health, and modern display/camera upgrades.`
      ),
      buildOption(
        'above',
        'Above Your Price Range',
        aboveName,
        aboveBrand,
        abovePrice,
        'Flagship camera, display & longevity',
        aboveSpecs,
        `Worth the stretch after subtracting ~₹${exchangeValue.toLocaleString()} trade-in bonus if you plan to keep your next phone 3–4+ years.`
      ),
    ],
  };
}

async function generateRecommendations(params: {
  deviceId: string;
  deviceLabel: string;
  basePrice: number;
  repairCost: number;
  exchangeValue: number;
  issueLabel: string;
  focusPreference: string;
}): Promise<{ introMessage: string; options: ReplacementOption[]; source: 'ai' | 'curated' }> {
  const { deviceId, deviceLabel, basePrice, repairCost, exchangeValue, issueLabel, focusPreference } = params;

  if (!process.env.GROQ_API_KEY) {
    return {
      ...getFallbackRecommendations(deviceId, deviceLabel, basePrice, exchangeValue, focusPreference),
      source: 'curated',
    };
  }

  const belowTarget = Math.max(10999, Math.round(basePrice * 0.72));
  const sameLow = Math.max(12000, Math.round(basePrice * 0.9));
  const sameHigh = Math.round(basePrice * 1.12);
  const aboveTarget = Math.round(basePrice * 1.35);

  const prompt = `You are Renewix's India Consumer Electronics Advisor (Year 2025/2026).
User's Current Device: ${deviceLabel} (Category: ${deviceId})
Reference / Current Bracket Price: ₹${basePrice}
Diagnosed Issue: ${issueLabel} (Estimated Repair Cost: ₹${repairCost})
Estimated Trade-In / Exchange Bonus: ₹${exchangeValue}
User Priority / Focus: ${focusPreference || 'balanced'}

Recommend EXACTLY 3 current, popular 2024/2025/2026 models sold in India in the same category (${deviceId}).
Do NOT recommend discontinued 2022/2023 models (avoid Redmi Note 12, Galaxy A54, OnePlus 11R, etc. — pick newer current equivalents like OnePlus Nord 4 / 13R / 13, Nothing Phone (2a) Plus / (3a), iQOO Neo 10R / 13, Samsung Galaxy A55 / S24 FE / S24 / S25, Motorola Edge 50 Pro, Apple iPhone 15 / 16):
1. tier: "below", tierLabel: "Below Your Price Range" — Around ₹${belowTarget} (clearly cheaper than ₹${basePrice}).
2. tier: "same", tierLabel: "Same Price Range" — Between ₹${sameLow} and ₹${sameHigh}.
3. tier: "above", tierLabel: "Above Your Price Range" — Around ₹${aboveTarget} (premium step-up).

Guidelines:
- Real Indian market INR integer prices (e.g., 24999, 39999, 49999).
- 4 concise highlights in "keySpecs".
- Concise 1-2 sentence "introMessage" introducing the 3 picks cleanly.

Return ONLY valid JSON:
{
  "introMessage": string,
  "options": [
    {
      "tier": "below" | "same" | "above",
      "tierLabel": string,
      "name": string,
      "brand": string,
      "priceINR": number,
      "bestFor": string,
      "keySpecs": string[],
      "whyPickThis": string
    }
  ]
}`;

  try {
    const completion = await groq.chat.completions.create({
      messages: [
        { role: 'system', content: 'You output strict JSON only. Recommend current 2024-2026 Indian market devices.' },
        { role: 'user', content: prompt },
      ],
      model: MODEL_ID,
      temperature: 0.25,
      response_format: { type: 'json_object' },
    });

    const raw = completion.choices[0]?.message?.content;
    if (!raw) throw new Error('Empty Groq response');
    const parsed = RecommendationsPayloadSchema.parse(JSON.parse(raw));

    const tierOrder: Record<PriceTier, number> = { below: 0, same: 1, above: 2 };
    const options: ReplacementOption[] = parsed.options
      .slice()
      .sort((a, b) => tierOrder[a.tier] - tierOrder[b.tier])
      .map((item) => ({
        tier: item.tier,
        tierLabel:
          item.tier === 'below'
            ? 'Below Your Price Range'
            : item.tier === 'same'
            ? 'Same Price Range'
            : 'Above Your Price Range',
        name: item.name,
        brand: item.brand,
        priceINR: Math.round(item.priceINR),
        netAfterExchangeINR: Math.max(Math.round(item.priceINR) - exchangeValue, 999),
        bestFor: item.bestFor,
        keySpecs: item.keySpecs.slice(0, 4),
        whyPickThis: item.whyPickThis,
        ...buildStoreLinks(item.name),
      }));

    return { introMessage: parsed.introMessage, options, source: 'ai' };
  } catch (error) {
    console.warn('[replacementChat] Falling back to curated tiers:', error);
    return {
      ...getFallbackRecommendations(deviceId, deviceLabel, basePrice, exchangeValue, focusPreference),
      source: 'curated',
    };
  }
}

function buildOfflineFaqReply(
  question: string,
  deviceLabel: string,
  basePrice: number,
  repairCost: number,
  exchangeValue: number,
  issueLabel: string,
  options: any[]
): string {
  const q = question.toLowerCase();
  const budget = extractRequestedBudgetINR(question);

  if (budget) {
    let picks: Array<{ name: string; price: string; note: string }> = [];
    let verdictPick = '';
    if (budget >= 65000) {
      picks = [
        { name: 'Apple iPhone 16', price: '₹72,900 – ₹77,900', note: 'Best-in-class video, A18 longevity & highest Indian resale retention.' },
        { name: 'Samsung Galaxy S25 / S24 Ultra', price: '₹74,999 – ₹89,999', note: '7 years of Galaxy AI & OS updates + pro zoom telephoto.' },
        { name: 'OnePlus 13 5G', price: '₹69,999', note: 'Snapdragon 8 Elite flagship speed, 6000mAh battery & 100W fast charging.' },
      ];
      verdictPick = `Around **₹${budget.toLocaleString()}**, pick the **OnePlus 13 5G** for battery + fast charging value, or the **iPhone 16** if camera video & long-term resale matter most.`;
    } else if (budget >= 42000) {
      picks = [
        { name: 'OnePlus 13R 5G (12GB/256GB)', price: '₹42,999 – ₹44,999', note: 'Snapdragon 8 Gen 3, huge 6000mAh battery, 80W charging & crisp flat AMOLED.' },
        { name: 'iQOO 12 / iQOO Neo 10R Flagship Tier', price: '₹44,999 – ₹49,999', note: 'Peak gaming FPS, 50MP + 64MP 3x periscope telephoto camera, ultra-fast flash charge.' },
        { name: 'Samsung Galaxy S24 5G / Vivo V40 Pro', price: '₹49,999 – ₹54,999', note: 'Compact flagship ergonomics + 7 yrs Samsung updates / ZEISS portrait optics.' },
      ];
      verdictPick = `For a **₹${budget.toLocaleString()}** budget, **OnePlus 13R 5G** saves ~₹5,000 below budget with phenomenal battery life, while **Samsung Galaxy S24 5G** (under bank offers) gives compact flagship feel and 7-year software support.`;
    } else if (budget >= 27000) {
      picks = [
        { name: 'OnePlus Nord 4 5G', price: '₹27,999 – ₹29,999', note: 'Metal unibody, Snapdragon 7+ Gen 3, 5500mAh + 100W charge, 4 OS updates.' },
        { name: 'Nothing Phone (3a) Pro / (2a) Plus', price: '₹27,999 – ₹31,999', note: 'Unique Glyph UI, clean bloatware-free Nothing OS, strong 50MP main & zoom lenses.' },
        { name: 'Realme GT 6T / iQOO Neo 10R', price: '₹28,999 – ₹33,999', note: 'Flagship-grade brightness display & heavy gaming thermals.' },
      ];
      verdictPick = `Around **₹${budget.toLocaleString()}**, go with **OnePlus Nord 4 5G** for balanced endurance & charging, or **Nothing Phone (3a) Pro** for clean software and cameras.`;
    } else {
      picks = [
        { name: 'CMF Phone 1 / Moto G85 5G', price: '₹14,999 – ₹17,999', note: 'Best clean 120Hz AMOLED value under ₹18k with reliable battery.' },
        { name: 'iQOO Z9 5G / Realme Narzo 70 Pro', price: '₹18,999 – ₹19,999', note: 'Bright AMOLED + Sony IMX882 OIS camera for crisp daylight & portrait shots.' },
        { name: 'Nothing Phone (2a) / OnePlus Nord CE4', price: '₹21,999 – ₹23,999', note: 'Smooth everyday UI, fast charging & dependable 3-year software support.' },
      ];
      verdictPick = `Around **₹${budget.toLocaleString()}**, **OnePlus Nord CE4** or **iQOO Z9 5G** delivers the smoothest day-to-day performance for the money.`;
    }

    const listText = picks.map((p) => `- **${p.name}** (${p.price}) — ${p.note}`).join('\n');
    return `### Top Phone Picks Around ₹${budget.toLocaleString()}\n${listText}\n\n- **After Trade-In:** Subtracting ~₹${exchangeValue.toLocaleString()} exchange credit brings your net out-of-pocket spend down cleanly.\n\n### Final Verdict\n${verdictPick}`;
  }

  if (q.includes('exchange') || q.includes('trade') || q.includes('crack') || q.includes('broken')) {
    return `### Exchange Value & Defect Rules\n- **Estimated Trade-In:** Around **₹${exchangeValue.toLocaleString()}** for ${deviceLabel} (${issueLabel}).\n- **Amazon / Flipkart Exchange:** Phones that power on with a readable IMEI qualify. Visible screen cracks or battery health drops usually trigger an instant deduction of **₹1,000–₹2,500** at doorstep pickup.\n- **Pro Tip:** Compare Amazon/Flipkart doorstep deduction against Cashify Instant Pickup — whichever pays more wins.\n\n### Final Verdict\nBack up your data and run a Cashify quick quote first; if doorstep exchange deducts over 35%, sell on Cashify directly and buy your replacement with bank card instant discount.`;
  }

  if (q.includes('repair') || q.includes('worth') || q.includes('save')) {
    const lowestReplaceNet = options[0]?.netAfterExchangeINR || Math.max(basePrice - exchangeValue, 8000);
    return `### Repair vs. Replace Financial Breakdown\n- **Estimated Repair Cost:** ~₹${repairCost.toLocaleString()}\n- **Net Replacement Cost (after ~₹${exchangeValue.toLocaleString()} exchange):** Starts around ~₹${lowestReplaceNet.toLocaleString()}\n- **Rule of Thumb:** Repairing stays smarter if the quote is under 35–40% of replacement cost and your motherboard/storage are healthy.\n\n### Final Verdict\nChoose **Repair** if the total bill stays under **₹${Math.round(lowestReplaceNet * 0.4).toLocaleString()}**; otherwise put that money plus your trade-in toward the **Same Price Range** phone for a fresh 1-year warranty and new battery.`;
  }

  if (q.includes('backup') || q.includes('data') || q.includes('transfer')) {
    return `### Zero-Loss Switch & Data Backup Checklist\n1. **WhatsApp Backup:** Settings → Chats → Chat Backup → upload to Google Drive / iCloud on Wi-Fi.\n2. **Photos & Contacts:** Confirm Google Photos / iCloud sync shows "Backup complete".\n3. **UPI & Banking Apps:** Move your active physical SIM (or convert eSIM QR) to the new phone first before logging out.\n4. **Turn Off Activation Lock:** Remove Google Account / Find My Device before factory reset.\n\n### Final Verdict\nNever factory reset your old phone until WhatsApp chats and your primary UPI bank app are active and verified on the new phone.`;
  }

  const pickLines =
    options?.length > 0
      ? options
          .map(
            (o: any) =>
              `- **${o.tierLabel}:** ${o.name} (~₹${Number(o.priceINR).toLocaleString()} sticker · ~₹${Number(o.netAfterExchangeINR).toLocaleString()} after trade-in)`
          )
          .join('\n')
      : `- **Budget Bracket:** Ask for any price like *"best phone around 50k"* or *"under 25k"*`;

  return `### Replacement Guide for ${deviceLabel}\n${pickLines}\n\n### Final Verdict\nAsk me about any specific budget (e.g. **"phone around 50k"**), camera/gaming comparisons, or broken-device exchange rules, and I will give you a clear recommendation.`;
}

async function generateChatReply(params: {
  deviceId: string;
  deviceLabel: string;
  basePrice: number;
  repairCost: number;
  exchangeValue: number;
  issueLabel: string;
  score?: number;
  comparison?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  currentOptions: any[];
}): Promise<{ reply: string; source: 'ai' | 'curated' }> {
  const {
    deviceId,
    deviceLabel,
    basePrice,
    repairCost,
    exchangeValue,
    issueLabel,
    score,
    comparison,
    messages,
    currentOptions,
  } = params;

  const latestQuestion = messages[messages.length - 1]?.content || '';

  if (!process.env.GROQ_API_KEY) {
    return {
      reply: buildOfflineFaqReply(latestQuestion, deviceLabel, basePrice, repairCost, exchangeValue, issueLabel, currentOptions),
      source: 'curated',
    };
  }

  const optionsSummary =
    currentOptions && currentOptions.length > 0
      ? currentOptions
          .map(
            (o: any) =>
              `- [${o.tierLabel || o.tier}] ${o.name}: Sticker ₹${o.priceINR}, Net after trade-in ~₹${o.netAfterExchangeINR}, Specs: ${(o.keySpecs || []).join(', ')}`
          )
          .join('\n')
      : 'No prior tier options loaded.';

  const systemPrompt = `You are Renewix's India Electronics & Smartphone Replacement Advisor (Year 2025/2026).

USER CONTEXT:
- Current Device: ${deviceLabel} (Category: ${deviceId})
- Current Reference Tier: ₹${basePrice}
- Diagnosed Issue: ${issueLabel} (Est. Repair: ₹${repairCost})
- Est. Trade-In Credit: ₹${exchangeValue}
- Repairability Score: ${score !== undefined ? `${score}/100` : 'N/A'} (${comparison || 'Evaluated'})

ACTIVE 3 TIER RECOMMENDATIONS:
${optionsSummary}

STRICT FORMATTING & ANSWER RULES:
1. NEVER output wide multi-column Markdown pipe tables ("| col | col |" or "|---|---|"). Tables break narrow chat drawers.
2. Format cleanly using short \`###\` headings, crisp bullet points (\`- **Device Name (₹Price):** Key point\`), and concise real-world takeaways.
3. ALWAYS handle custom budget queries accurately! If the user asks for phones around any price (e.g. "50k", "50 thousand", "under 25k", "₹30,000"), recommend 2–3 current 2024–2026 Indian market phones around that exact budget with realistic INR prices and net cost after ~₹${exchangeValue} exchange.
4. ALWAYS end EVERY response with a dedicated final section headed exactly:
### Final Verdict
followed by 1–2 bold, decisive sentences telling the user clearly which single choice wins for their case and why.`;

  try {
    const completion = await groq.chat.completions.create({
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages.slice(-8).map((m) => ({
          role: m.role,
          content: m.content.slice(0, 3000),
        })),
      ],
      model: MODEL_ID,
      temperature: 0.3,
      max_tokens: 800,
    });

    const content = completion.choices[0]?.message?.content?.trim();
    if (!content) throw new Error('Empty chat response');
    return { reply: content, source: 'ai' };
  } catch (error) {
    console.warn('[replacementChat] Chat fallback used:', error);
    return {
      reply: buildOfflineFaqReply(latestQuestion, deviceLabel, basePrice, repairCost, exchangeValue, issueLabel, currentOptions),
      source: 'curated',
    };
  }
}

export const handler = async (event: HttpRequest): Promise<HttpResponse> => {
  try {
    let rawBody: any = {};
    try {
      rawBody = typeof event.body === 'string' ? JSON.parse(event.body || '{}') : event.body || {};
    } catch {
      return validationError('Request body must be valid JSON');
    }

    if (event.rawPath?.includes('recommendations') && !rawBody.action) {
      rawBody.action = 'recommend';
    }

    const parsed = RequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return validationError(parsed.error.errors.map((e) => e.message).join(', '));
    }

    const data = parsed.data;
    const deviceId = data.deviceId || 'smartphone';
    const deviceLabel = formatDeviceName(data.brand, data.model, deviceId);
    const basePrice =
      data.currentPriceINR && data.currentPriceINR > 2000
        ? Math.round(data.currentPriceINR)
        : getDefaultBasePrice(deviceId);
    const exchangeValue =
      data.exchangeValueINR !== undefined && data.exchangeValueINR !== null
        ? Math.round(data.exchangeValueINR)
        : Math.max(1500, Math.round(basePrice * 0.2));
    const repairCost =
      data.repairCostINR !== undefined && data.repairCostINR !== null
        ? Math.round(data.repairCostINR)
        : Math.round(basePrice * 0.18);
    const issueLabel = data.issueLabel || 'Hardware issue';
    const focusPreference = data.focusPreference || 'balanced';

    if (data.action === 'recommend') {
      const result = await generateRecommendations({
        deviceId,
        deviceLabel,
        basePrice,
        repairCost,
        exchangeValue,
        issueLabel,
        focusPreference,
      });

      return ok({
        basePriceINR: basePrice,
        exchangeValueINR: exchangeValue,
        repairCostINR: repairCost,
        ...result,
      });
    }

    const messages = data.messages || [];
    if (messages.length === 0) {
      return validationError('messages array cannot be empty when action is chat');
    }

    const chatResult = await generateChatReply({
      deviceId,
      deviceLabel,
      basePrice,
      repairCost,
      exchangeValue,
      issueLabel,
      score: data.score ?? undefined,
      comparison: data.comparison ?? undefined,
      messages,
      currentOptions: data.currentOptions || [],
    });

    return ok(chatResult);
  } catch (error) {
    console.error('[replacementChat] Unexpected error:', error);
    return internalError('processing replacement chat');
  }
};
