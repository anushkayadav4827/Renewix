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
  content: z.string().min(1).max(2000),
});

const RequestSchema = z.object({
  action: z.enum(['recommend', 'chat']).default('chat'),
  deviceId: z.string().optional(),
  brand: z.string().optional(),
  model: z.string().optional(),
  currentPriceINR: z.number().nonnegative().optional(),
  repairCostINR: z.number().nonnegative().optional(),
  exchangeValueINR: z.number().nonnegative().optional(),
  issueLabel: z.string().optional(),
  score: z.number().optional(),
  comparison: z.string().optional(),
  focusPreference: z.string().optional(),
  messages: z.array(ChatMessageSchema).optional(),
  currentOptions: z.array(z.any()).optional(),
});

function buildStoreLinks(name: string) {
  const q = encodeURIComponent(name);
  return {
    amazonUrl: `https://www.amazon.in/s?k=${q}`,
    flipkartUrl: `https://www.flipkart.com/search?q=${q}`,
  };
}

function getDefaultBasePrice(deviceId: string): number {
  const map: Record<string, number> = {
    smartphone: 26999,
    laptop: 54999,
    tablet: 29999,
    headphones: 4999,
    smartwatch: 7999,
    television: 34999,
    camera: 49999,
  };
  return map[deviceId.toLowerCase()] || 26999;
}

function getFallbackRecommendations(
  deviceId: string,
  brand: string,
  model: string,
  basePrice: number,
  exchangeValue: number,
  focus: string
): { introMessage: string; options: ReplacementOption[] } {
  const id = deviceId.toLowerCase();
  const focusNote = focus && focus !== 'balanced' ? ` tuned for ${focus}` : '';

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
    const belowPrice = Math.max(29990, Math.round((basePrice * 0.75) / 500) * 500);
    const samePrice = Math.max(39990, Math.round(basePrice / 500) * 500);
    const abovePrice = Math.max(54990, Math.round((basePrice * 1.32) / 500) * 500);
    return {
      introMessage: `Here are 3 curated laptop alternatives compared to your ${brand} ${model} (~₹${basePrice.toLocaleString()})${focusNote}, sorted below, within, and above your current price bracket:`,
      options: [
        buildOption(
          'below',
          'Below Your Price Range',
          'ASUS Vivobook 15 (16GB / 512GB)',
          'ASUS',
          belowPrice,
          'Budget productivity & value savings',
          ['Intel Core i5 / Ryzen 5', '15.6" FHD Anti-Glare', '16GB RAM + 512GB NVMe SSD', 'Lightweight everyday chassis'],
          `Saves ~₹${Math.max(0, basePrice - belowPrice).toLocaleString()} upfront vs your original bracket while still giving crisp multitasking.`
        ),
        buildOption(
          'same',
          'Same Price Range',
          'Lenovo IdeaPad Slim 5 (Intel Core Ultra)',
          'Lenovo',
          samePrice,
          'Direct balanced upgrade at same budget',
          ['Metal slim build', '100% sRGB IPS / OLED option', 'All-day battery + USB-C PD', '3-Year warranty bundle options'],
          `Matches your ${brand} ${model} budget directly while upgrading thermals, display clarity, and fresh battery health.`
        ),
        buildOption(
          'above',
          'Above Your Price Range',
          'Apple MacBook Air M2 / M3 (16GB)',
          'Apple',
          abovePrice,
          'Long-term durability & top resale value',
          ['Fanless Apple Silicon speed', '15–18 hr battery backup', 'Liquid Retina IPS display', '5+ yrs macOS longevity'],
          `Costs more upfront, but delivers double the battery lifespan and the highest 3-year resale retention in India.`
        ),
      ],
    };
  }

  // Default: Smartphone tiers scaled sensibly around the user's current price
  let belowName = 'CMF Phone 1 / Moto G85 5G';
  let belowBrand = 'Nothing / Motorola';
  let belowSpecs = ['120Hz AMOLED Display', '5000mAh All-Day Battery', 'Clean Near-Stock Android', '5G Ready + OIS Camera'];

  let sameName = 'OnePlus Nord 4 5G / Nothing Phone (2a) Plus';
  let sameBrand = 'OnePlus / Nothing';
  let sameSpecs = ['Snapdragon 7+ Gen 3 / Dimensity 7350', '120Hz 1.5K AMOLED', '5500mAh + 80W–100W Fast Charge', '4 Years OS & Security Updates'];

  let aboveName = 'OnePlus 12R 5G / Samsung Galaxy S24 FE';
  let aboveBrand = 'OnePlus / Samsung';
  let aboveSpecs = ['Flagship Snapdragon / Exynos Chipset', '50MP OIS Flagship Sensor', 'LTPO AMOLED + Gorilla Glass', 'Long-Term Flagship Support'];

  if (basePrice >= 55000) {
    belowName = 'OnePlus 13R 5G (12GB / 256GB)';
    belowBrand = 'OnePlus';
    belowSpecs = ['Snapdragon 8 Gen 3', '6000mAh Silicon-Carbon Battery', '120Hz ProXDR AMOLED', '80W SUPERVOOC Charge'];

    sameName = 'Apple iPhone 15 / Samsung Galaxy S24 5G';
    sameBrand = 'Apple / Samsung';
    sameSpecs = ['Flagship SoC + 5+ Yrs OS Support', 'IP68 Water & Dust Resistance', 'Pro-grade 48/50MP OIS Camera', 'High Indian Resale Value'];

    aboveName = 'Apple iPhone 16 Pro / Samsung Galaxy S25 Ultra';
    aboveBrand = 'Apple / Samsung';
    aboveSpecs = ['Pro-Tier Titanium / Grade-5 Frame', '5x Optical Telephoto + 4K120', '7 Years Software Longevity', 'Top Exchange Recovery Later'];
  } else if (basePrice <= 18000) {
    belowName = 'Redmi 13 5G / Moto G64 5G';
    belowBrand = 'Xiaomi / Motorola';
    belowSpecs = ['5G Snapdragon / Dimensity', '6000mAh / 5000mAh Battery', '120Hz FHD+ Display', 'Fast 33W Charger Included'];

    sameName = 'iQOO Z9 5G / Nothing CMF Phone 1';
    sameBrand = 'iQOO / Nothing';
    sameSpecs = ['AMOLED 120Hz 1800nits Peak', 'Sony IMX882 OIS Sensor', '5000mAh + 44W FlashCharge', 'Clean Lag-Free Performance'];

    aboveName = 'Nothing Phone (2a) / OnePlus Nord CE4';
    aboveBrand = 'Nothing / OnePlus';
    aboveSpecs = ['100W / 45W Fast Charging', 'Snapdragon 7 Gen 3 / Dimensity 7200 Pro', 'Dual 50MP Camera Setup', '3+ Years Android Updates'];
  }

  const belowPrice = Math.max(9999, Math.round((basePrice * 0.72) / 500) * 500 - 1);
  const samePrice = Math.max(12999, Math.round(basePrice / 500) * 500 - 1);
  const abovePrice = Math.max(19999, Math.round((basePrice * 1.35) / 500) * 500 - 1);

  return {
    introMessage: `Here are 3 smart smartphone replacement picks for your ${brand} ${model} (~₹${basePrice.toLocaleString()})${focusNote} — covering a budget option below your price, a direct match in the same range, and a step-up option above it:`,
    options: [
      buildOption(
        'below',
        'Below Your Price Range',
        belowName,
        belowBrand,
        belowPrice,
        'Best value & cash savings',
        belowSpecs,
        `Keeps your upgrade ₹${Math.max(0, basePrice - belowPrice).toLocaleString()} cheaper than your original bracket while still upgrading battery health and 5G reliability.`
      ),
      buildOption(
        'same',
        'Same Price Range',
        sameName,
        sameBrand,
        samePrice,
        'Direct upgrade in your exact budget',
        sameSpecs,
        `Same tier as your ${brand} ${model}, giving you 100% battery health, fresh 1-year warranty, and modern display/camera specs.`
      ),
      buildOption(
        'above',
        'Above Your Price Range',
        aboveName,
        aboveBrand,
        abovePrice,
        'Premium flagship longevity & camera',
        aboveSpecs,
        `Worth stretching slightly after subtracting ~₹${exchangeValue.toLocaleString()} exchange value for flagship performance and longer resale life.`
      ),
    ],
  };
}

async function generateRecommendations(params: {
  deviceId: string;
  brand: string;
  model: string;
  basePrice: number;
  repairCost: number;
  exchangeValue: number;
  issueLabel: string;
  focusPreference: string;
}): Promise<{ introMessage: string; options: ReplacementOption[]; source: 'ai' | 'curated' }> {
  const { deviceId, brand, model, basePrice, repairCost, exchangeValue, issueLabel, focusPreference } = params;

  if (!process.env.GROQ_API_KEY) {
    return {
      ...getFallbackRecommendations(deviceId, brand, model, basePrice, exchangeValue, focusPreference),
      source: 'curated',
    };
  }

  const belowTarget = Math.max(9000, Math.round(basePrice * 0.72));
  const sameLow = Math.max(10000, Math.round(basePrice * 0.9));
  const sameHigh = Math.round(basePrice * 1.12);
  const aboveTarget = Math.round(basePrice * 1.35);

  const prompt = `You are Renewix's India Electronics & Smartphone Replacement Advisor.
The user currently owns: ${brand} ${model} (Category: ${deviceId})
Current / Original Device Price: ₹${basePrice}
Diagnosed Issue: ${issueLabel} (Estimated Repair Cost: ₹${repairCost})
Estimated Trade-In / Exchange Value: ₹${exchangeValue}
User Priority / Focus: ${focusPreference || 'balanced best all-rounder'}

Recommend EXACTLY 3 real, currently popular models in the Indian market in the same category (${deviceId}):
1. tier: "below", tierLabel: "Below Your Price Range" — Priced around ₹${belowTarget} (clearly cheaper than ₹${basePrice} to maximize savings).
2. tier: "same", tierLabel: "Same Price Range" — Priced between ₹${sameLow} and ₹${sameHigh} (matching their current device tier).
3. tier: "above", tierLabel: "Above Your Price Range" — Priced around ₹${aboveTarget} (worthwhile flagship/premium step-up).

Guidelines:
- Use accurate real Indian street/Flipkart/Amazon pricing in INR (integer numbers, e.g., 24999, 34999).
- Respect the user's priority focus (${focusPreference}) in selecting phones/devices and writing whyPickThis.
- Give 4 concise spec highlights per option in "keySpecs" (processor, display, battery/charging, camera/OS updates).
- Write a warm, direct 1-2 sentence "introMessage" summarizing how these 3 options compare with repairing (${issueLabel} at ~₹${repairCost}).

Return ONLY a valid JSON object matching:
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
        { role: 'system', content: 'You output strict JSON only. Recommend real Indian market devices.' },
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
      ...getFallbackRecommendations(deviceId, brand, model, basePrice, exchangeValue, focusPreference),
      source: 'curated',
    };
  }
}

async function generateChatReply(params: {
  deviceId: string;
  brand: string;
  model: string;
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
    brand,
    model,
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
      reply: buildOfflineFaqReply(latestQuestion, brand, model, basePrice, repairCost, exchangeValue, issueLabel, currentOptions),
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
      : 'No prior options loaded yet.';

  const systemPrompt = `You are the Renewix Replacement Advisor Chatbot — an unbiased, sharp Indian smartphone & electronics expert.

USER'S CURRENT DEVICE & DIAGNOSIS CONTEXT:
- Current Device: ${brand} ${model} (Category: ${deviceId})
- Reference / Current Bracket Price: ₹${basePrice}
- Diagnosed Issue: ${issueLabel}
- Estimated Repair Cost: ₹${repairCost}
- Estimated Exchange / Trade-In Value (broken/used): ₹${exchangeValue}
- Repairability Score: ${score !== undefined ? `${score}/100` : 'N/A'} (${comparison || 'Evaluated'})

CURRENT 3 TIER RECOMMENDATIONS SHOWN TO USER:
${optionsSummary}

WHAT YOU MUST DO:
1. Clarify ANY question about replacing the device:
   - Compare the 3 options (below / same / above price range) on camera, gaming, battery, display, software updates, or after-sales service centers in India.
   - Answer trade-in & exchange questions (Amazon/Flipkart exchange inspection for cracked screens/battery issues, Cashify quotes, wiping data before handover, SIM/eSIM transfer, WhatsApp backup).
   - Explain repair-vs-replace break-even math using the exact ₹ figures above, bank/no-cost EMI card offers, upcoming sale timing (Republic Day / Big Billion Days / Great Indian Festival), or refurbished alternatives.
   - If the user asks for phones at a specific budget or for a specific use-case (e.g., "under 20k", "best camera phone", "compact phone"), give 2-3 specific real Indian models with realistic INR prices.
2. Keep replies clear, structured, scannable (short paragraphs or bullet points with **bold** model names/prices), friendly, and honest. Never invent fake coupon codes.`;

  try {
    const completion = await groq.chat.completions.create({
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages.slice(-10).map((m) => ({ role: m.role, content: m.content })),
      ],
      model: MODEL_ID,
      temperature: 0.35,
      max_tokens: 750,
    });

    const content = completion.choices[0]?.message?.content?.trim();
    if (!content) throw new Error('Empty chat response');
    return { reply: content, source: 'ai' };
  } catch (error) {
    console.warn('[replacementChat] Chat fallback used:', error);
    return {
      reply: buildOfflineFaqReply(latestQuestion, brand, model, basePrice, repairCost, exchangeValue, issueLabel, currentOptions),
      source: 'curated',
    };
  }
}

function buildOfflineFaqReply(
  question: string,
  brand: string,
  model: string,
  basePrice: number,
  repairCost: number,
  exchangeValue: number,
  issueLabel: string,
  options: any[]
): string {
  const q = question.toLowerCase();

  if (q.includes('exchange') || q.includes('trade') || q.includes('crack') || q.includes('broken')) {
    return `For your **${brand} ${model}** (${issueLabel}), estimated trade-in value is around **₹${exchangeValue.toLocaleString()}**.\n\n• **Flipkart & Amazon Exchange:** Accepts phones that turn on with working touch/IMEI; heavy screen cracks lower final pickup deduction by ₹1,000–₹2,500.\n• **Before handover:** Back up WhatsApp + Google Photos, remove your Google/Apple ID lock (FRP/Find My), and factory reset only at pickup.`;
  }

  if (q.includes('repair') || q.includes('worth') || q.includes('save')) {
    const lowestReplaceNet = options[0]?.netAfterExchangeINR || Math.max(basePrice - exchangeValue, 8000);
    return `Here is the exact math for your **${brand} ${model}**:\n\n• **Repair Estimate:** ~₹${repairCost.toLocaleString()}\n• **Net Replacement Cost (after ~₹${exchangeValue.toLocaleString()} trade-in):** Starts around ~₹${lowestReplaceNet.toLocaleString()}\n\nIf repair is below **35–40%** of the replacement net cost and your motherboard/storage are healthy, repairing saves significant upfront cash. If you also want a fresh battery, 1-year warranty, and new 5G hardware, choosing the **Same Price Range** or **Below Price Range** pick gives clean value.`;
  }

  if (q.includes('backup') || q.includes('data') || q.includes('transfer')) {
    return `**Zero-Loss Phone Switch Checklist:**\n• **WhatsApp:** Settings → Chats → Chat backup → Back up to Google Drive / iCloud.\n• **Photos & Contacts:** Enable Google Photos sync & verify Contacts sync under Accounts.\n• **Banking & UPI Apps:** Keep your active SIM in the new phone first so SMS verification completes cleanly.\n• **eSIM users:** Request eSIM QR migration before wiping your ${brand} ${model}.`;
  }

  const pickList =
    options?.length > 0
      ? options.map((o: any) => `• **${o.tierLabel}:** ${o.name} (~₹${Number(o.priceINR).toLocaleString()} sticker / ~₹${Number(o.netAfterExchangeINR).toLocaleString()} net)`).join('\n')
      : '';

  return `Here is a quick breakdown for your **${brand} ${model}** (~₹${basePrice.toLocaleString()} bracket):\n\n${pickList}\n\nAsk me anything specific—such as camera/battery differences between these picks, exchange deductions for ${issueLabel}, bank/sale timing, or a custom budget like *"best under ₹20,000"*.`;
}

export const handler = async (event: HttpRequest): Promise<HttpResponse> => {
  try {
    let rawBody: any = {};
    try {
      rawBody = typeof event.body === 'string' ? JSON.parse(event.body || '{}') : event.body || {};
    } catch {
      return validationError('Request body must be valid JSON');
    }

    // Default action to 'recommend' when hitting /replacement/recommendations directly
    if (event.rawPath?.includes('recommendations') && !rawBody.action) {
      rawBody.action = 'recommend';
    }

    const parsed = RequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return validationError(parsed.error.errors.map((e) => e.message).join(', '));
    }

    const data = parsed.data;
    const deviceId = data.deviceId || 'smartphone';
    const brand = data.brand && data.brand !== 'Your' ? data.brand : 'Your';
    const model = data.model && data.model !== 'Device' ? data.model : 'Smartphone';
    const basePrice =
      data.currentPriceINR && data.currentPriceINR > 2000
        ? Math.round(data.currentPriceINR)
        : getDefaultBasePrice(deviceId);
    const exchangeValue =
      data.exchangeValueINR !== undefined
        ? Math.round(data.exchangeValueINR)
        : Math.max(1500, Math.round(basePrice * 0.2));
    const repairCost = data.repairCostINR !== undefined ? Math.round(data.repairCostINR) : Math.round(basePrice * 0.18);
    const issueLabel = data.issueLabel || 'Hardware issue';
    const focusPreference = data.focusPreference || 'balanced';

    if (data.action === 'recommend') {
      const result = await generateRecommendations({
        deviceId,
        brand,
        model,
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
      brand,
      model,
      basePrice,
      repairCost,
      exchangeValue,
      issueLabel,
      score: data.score,
      comparison: data.comparison,
      messages,
      currentOptions: data.currentOptions || [],
    });

    return ok(chatResult);
  } catch (error) {
    console.error('[replacementChat] Unexpected error:', error);
    return internalError('processing replacement chat');
  }
};
