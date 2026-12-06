import Groq from 'groq-sdk';
import { HttpRequest, HttpResponse, ok, err, validationError, internalError } from '../lib/responses';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY || '',
});

const MODEL_ID = process.env.GROQ_MODEL_ID || 'openai/gpt-oss-120b';

export const handler = async (event: HttpRequest): Promise<HttpResponse> => {
  try {
    let body: any = {};
    try {
      body = typeof event.body === 'string' ? JSON.parse(event.body || '{}') : event.body || {};
    } catch {
      return validationError('Request body must be valid JSON');
    }

    const {
      brand = 'OnePlus',
      model = 'Device',
      deviceId = 'smartphone',
      purchasePriceINR = 42999,
      ageYears = 2,
      issue = 'Hardware malfunction',
      detectedSpecs = 'Standard hardware',
      answers = {},
      warrantyStatus = 'OUT_OF_WARRANTY',
      priorRepairs = 'NONE',
      usageIntensity = 'MODERATE',
    } = body;

    if (!process.env.GROQ_API_KEY) {
      return err('CONFIG_MISSING', 'GROQ_API_KEY not configured on server', 503);
    }

    const marketPrompt = `You are a senior Indian consumer electronics market pricing analyst and device longevity specialist for Renewix.
Target Device: ${brand} ${model} (Category: ${deviceId})
Original Purchase Price: ₹${purchasePriceINR}
Device Age: ${Number(ageYears).toFixed(1)} years
Reported Defect / Issue: ${issue}
Intake Specs: ${detectedSpecs}
Diagnostic Telemetry Answers: ${JSON.stringify(answers)}
Warranty: ${warrantyStatus}, Prior Repairs: ${priorRepairs}, Usage: ${usageIntensity}

Perform deep Indian market price verification and technical arbitration:
1. Replacement Market Pricing:
   - Estimate realistic Flipkart, Amazon India, and Cashify replacement prices for this exact model (or equivalent successor if discontinued) in INR.
   - Estimate Cashify / second-hand trade-in value for broken vs working unit.
2. Repair Market Pricing:
   - Estimate realistic Indian repair costs (genuine OEM authorized service center vs certified third-party micro-soldering/panel rebonding labs).
3. Repairability Score (0-100):
   - Assess parts availability in India, modularity, repair complexity, age factor, and residual utility.
4. Repair vs. Replace Arbitration:
   - Apply the 50% economic rule, annualised cost of ownership (cost-per-year), and residual lifespan.
   - Set comparison to "repair_recommended" (if repair is significantly more cost-effective) or "replacement_recommended" (if repair exceeds ~50% of value or device is obsolete).
5. Comprehensive Multi-Agent Debate with Valid, Model-Specific Reasons:
   - For OnePlus devices with vertical green/purple lines: explicitly reference the OnePlus India Lifetime Screen Warranty / free voucher policy, 120Hz Fluid AMOLED panel replacement costs, and trade-in dynamics.
   - For Apple devices: explicitly reference Apple Authorized Service Provider (AASP) TrueTone screen calibration, serialised part warnings, and high residual value.
   - For Samsung devices: reference Samsung Service Center OCTA display assembly with frame replacement costs.
   - For laptops/appliances: reference component level repairs (e.g. thermal paste, MOSFETs, compressor relays, drum bearings).
   - Ensure the Pros and Cons are deeply specific to ${brand} ${model} and NOT generic bullet points!

Return ONLY a valid JSON object matching this schema:
{
  "likelyIssue": string,
  "likelyIssueLabel": string,
  "likelyIssueReason": {
    "observed": string,
    "likelyCause": string,
    "recommendedFix": string,
    "outlook": string
  },
  "score": number,
  "scoreBand": string,
  "scoreBreakdown": {
    "partsAvailabilityScore": number,
    "complexityScore": number,
    "costRatioScore": number,
    "ageFactorScore": number,
    "usabilityScore": number
  },
  "comparison": "repair_recommended" | "replacement_recommended" | "borderline",
  "confidence": "high" | "medium",
  "repairCostRange": { "minINR": number, "maxINR": number },
  "replacementCostRange": { "minINR": number, "maxINR": number },
  "repairCostPerYear": number,
  "replaceCostPerYear": number,
  "debate": {
    "repairArgument": {
      "summary": string,
      "keyPoints": string[],
      "pros": string[],
      "cons": string[],
      "bottomLine": string
    },
    "replaceArgument": {
      "summary": string,
      "keyPoints": string[],
      "pros": string[],
      "cons": string[],
      "bottomLine": string
    },
    "winner": "REPAIR" | "REPLACE"
  },
  "marketContext": {
    "amazonPriceINR": number,
    "flipkartPriceINR": number,
    "cashifyResaleINR": number
  }
}`;

    const completion = await groq.chat.completions.create({
      model: MODEL_ID,
      messages: [{ role: 'user', content: marketPrompt }],
      response_format: { type: 'json_object' },
      temperature: 0.1,
    });

    const content = completion.choices?.[0]?.message?.content;
    if (!content) {
      return err('LLM_EMPTY', 'Empty response from Groq market analyzer', 502);
    }

    const parsed = JSON.parse(content);
    return ok(parsed);
  } catch (error) {
    console.error('[marketVerdict] Error:', error);
    return internalError('evaluating market verdict');
  }
};
