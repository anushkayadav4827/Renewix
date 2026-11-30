import { APIGatewayProxyEventV2, APIGatewayProxyHandlerV2 } from 'aws-lambda';
import { ok, err, validationError, internalError } from '../lib/responses';

const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

const GEMINI_MODELS = [
  'gemini-2.0-flash',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
];

/**
 * Server-side Groq Multi-Vision caller (qwen/qwen3.8-27b)
 * Keeps API keys completely private on the server.
 */
async function callServerGroqVision(
  prompt: string,
  base64Image: string,
  mimeType: string,
  maxTokens = 500,
  timeoutMs = 15000
): Promise<any> {
  if (!GROQ_API_KEY) {
    throw new Error('GROQ_API_KEY is not configured on server');
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${GROQ_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'qwen/qwen3.8-27b',
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              {
                type: 'image_url',
                image_url: {
                  url: `data:${mimeType || 'image/jpeg'};base64,${base64Image}`,
                },
              },
            ],
          },
        ],
        temperature: 0.1,
        max_tokens: maxTokens,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Groq Vision returned HTTP ${res.status}: ${errText.slice(0, 150)}`);
    }

    const data = (await res.json()) as any;
    const rawContent = data.choices?.[0]?.message?.content;
    if (!rawContent) throw new Error('Groq Vision returned empty response');

    // Extract JSON block
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    const cleaned = rawContent.replace(/```json/gi, '').replace(/```/g, '').trim();
    return JSON.parse(cleaned);
  } catch (err: any) {
    clearTimeout(timeoutId);
    throw err;
  }
}

/**
 * Server-side Gemini Vision fallback caller
 */
async function callServerGeminiVision(
  prompt: string,
  base64Image: string,
  mimeType: string,
  maxTokens = 350,
  timeoutMs = 12000
): Promise<any> {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on server');
  }

  let lastError: any = null;

  for (const model of GEMINI_MODELS) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  { inlineData: { mimeType: mimeType || 'image/jpeg', data: base64Image } },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: maxTokens,
            },
          }),
          signal: controller.signal,
        }
      );

      clearTimeout(timeoutId);

      if (res.ok) {
        const data = (await res.json()) as any;
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          const jsonMatch = text.match(/\{[\s\S]*\}/);
          if (jsonMatch) return JSON.parse(jsonMatch[0]);
          const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim();
          return JSON.parse(cleaned);
        }
      }
    } catch (err) {
      clearTimeout(timeoutId);
      lastError = err;
    }
  }

  throw lastError || new Error('All Gemini Vision models failed');
}

export const handler: APIGatewayProxyHandlerV2 = async (event: APIGatewayProxyEventV2) => {
  try {
    let body: any = {};
    try {
      body = JSON.parse(event.body || '{}');
    } catch {
      return validationError('Request body must be valid JSON');
    }

    const { action, base64Image, mimeType, deviceCategory, fileName, isVideo } = body;

    // Security validation: ensure image payload exists and is reasonable (< 15MB base64)
    if (!base64Image || typeof base64Image !== 'string') {
      return validationError('base64Image string is required');
    }

    if (base64Image.length > 20 * 1024 * 1024) {
      return err('PAYLOAD_TOO_LARGE', 'Image exceeds 15MB limit', 413);
    }

    const cleanCategory = String(deviceCategory || 'smartphone').toLowerCase();
    const cleanMime = String(mimeType || 'image/jpeg');
    const fileHint = fileName ? ` (Image filename: ${fileName})` : '';

    if (action === 'specs' || (event.rawPath && event.rawPath.includes('detect-specs'))) {
      const prompt = `You are a specialist high-precision consumer electronics vision identification AI for Renewix.
Analyze this image of a "${cleanCategory}"${fileHint}.
Examine the hardware frame, punch hole camera position, status bar icons, clock font (e.g. red number '1' in clock such as 1:12 indicating OnePlus OxygenOS), UI launcher styling, and visible damage.

Extract exact specifications in JSON format:
{
  "brand": string (e.g. "OnePlus", "Apple", "Samsung", "Xiaomi", "Google", "Dell", "HP", "Sony", etc.),
  "model": string (exact model name e.g. "OnePlus 9R", "OnePlus 12R", "OnePlus 8T", "iPhone 14 Pro", "Galaxy S23", etc.),
  "purchaseDate": string (YYYY-MM format e.g. "2023-04"),
  "purchasePriceINR": string (numeric string in Indian Rupees e.g. "42999", "69999", "34999"),
  "warrantyStatus": "IN_WARRANTY" | "OUT_OF_WARRANTY",
  "priorRepairs": "NONE" | "1" | "2+",
  "usageIntensity": "LIGHT" | "MODERATE" | "HEAVY",
  "detectedSpecs": string (concise specs summary: display type, processor, RAM),
  "detectedDamage": string (observed physical damage or display lines),
  "summary": string (one sentence model identification summary)
}
Return ONLY valid JSON.`;

      let rawResult: any = null;
      try {
        rawResult = await callServerGroqVision(prompt, base64Image, cleanMime, 500, 15000);
      } catch (groqErr: any) {
        console.warn('[inspectVision] Groq server attempt issue:', groqErr.message);
        try {
          rawResult = await callServerGeminiVision(prompt, base64Image, cleanMime, 400, 12000);
        } catch (gemErr: any) {
          console.error('[inspectVision] Gemini fallback failed:', gemErr.message);
          return err('VISION_FAILED', 'Both Groq and Gemini vision inference failed', 502);
        }
      }

      return ok(rawResult);
    } else {
      // Default to damage/glitch inspection
      const prompt = `You are an expert diagnostic hardware repair technician and visual defect inspector for Renewix.
Analyze this image from a user reporting a broken "${cleanCategory}".
${isVideo ? 'Note: This is a motion glitch frame captured from a user video recording of the fault.' : ''}

Examine physical defects:
1. Glass / Screen: cracks, shattered matrix, vertical green/purple/white OLED laser lines, horizontal banding, dead pixel clusters, bleeding OLED ink spots, digitizer separation.
2. Body & Frame: bent chassis, dented corners, swollen backplate (battery swelling), loose ports.
3. Glitch Behavior: bootloop logo, backlight flicker, color inversion, GPU artifacts.

Return ONLY a valid JSON object matching this schema:
{
  "problemDescription": string (detailed, professional 1-2 sentence description of the observed defect),
  "matchedSymptomId": string (best match: "screen_cracked", "battery_drain", "not_charging", "water_damage", "camera_not_working", "buttons_unresponsive", "network_issues"),
  "observedDamage": string (specific physical observations e.g. "Vertical green line down center with minor lower bezel impact"),
  "severity": "minor" | "moderate" | "severe" | "critical_safety"
}`;

      let rawResult: any = null;
      try {
        rawResult = await callServerGroqVision(prompt, base64Image, cleanMime, 350, 15000);
      } catch (groqErr: any) {
        console.warn('[inspectVision] Groq damage inspection issue:', groqErr.message);
        try {
          rawResult = await callServerGeminiVision(prompt, base64Image, cleanMime, 350, 12000);
        } catch (gemErr: any) {
          console.error('[inspectVision] Gemini damage fallback failed:', gemErr.message);
          return err('VISION_FAILED', 'Damage inspection inference failed', 502);
        }
      }

      return ok(rawResult);
    }
  } catch (err: any) {
    console.error('[inspectVision] Unexpected error:', err);
    return internalError('inspecting hardware vision payload');
  }
};
