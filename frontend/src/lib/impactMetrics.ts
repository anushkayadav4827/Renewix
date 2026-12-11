/**
 * Dynamic Environmental Lifecycle Impact Estimator
 * Calculates estimated e-waste mass avoided, embodied CO2e prevented,
 * and manufacturing water conserved based on device category, price tier,
 * and repair-vs-trade-in path.
 */

export interface EnvironmentalImpactResult {
  ewasteGrams: number;
  ewasteDisplay: string;
  co2Kg: number;
  waterLitres: number;
  categoryLabel: string;
}

interface CategoryLCABaseline {
  label: string;
  massGrams: number;
  co2Kg: number;
  waterLitres: number;
  refPriceINR: number;
}

const CATEGORY_BASELINES: Record<string, CategoryLCABaseline> = {
  smartphone: { label: 'Smartphone', massGrams: 195, co2Kg: 62, waterLitres: 1300, refPriceINR: 28000 },
  laptop: { label: 'Laptop', massGrams: 1650, co2Kg: 235, waterLitres: 14500, refPriceINR: 58000 },
  tablet: { label: 'Tablet', massGrams: 480, co2Kg: 98, waterLitres: 3200, refPriceINR: 32000 },
  headphones: { label: 'Audio / Headphones', massGrams: 240, co2Kg: 28, waterLitres: 680, refPriceINR: 6000 },
  smartwatch: { label: 'Smartwatch', massGrams: 65, co2Kg: 24, waterLitres: 520, refPriceINR: 10000 },
  television: { label: 'Television', massGrams: 11500, co2Kg: 420, waterLitres: 18500, refPriceINR: 40000 },
  gaming_console: { label: 'Gaming Console', massGrams: 3800, co2Kg: 165, waterLitres: 6400, refPriceINR: 48000 },
  camera: { label: 'Camera', massGrams: 640, co2Kg: 112, waterLitres: 2900, refPriceINR: 55000 },
  washing_machine: { label: 'Washing Machine', massGrams: 54000, co2Kg: 380, waterLitres: 22000, refPriceINR: 32000 },
  refrigerator: { label: 'Refrigerator', massGrams: 62000, co2Kg: 490, waterLitres: 26000, refPriceINR: 35000 },
  air_conditioner: { label: 'Air Conditioner', massGrams: 42000, co2Kg: 440, waterLitres: 19000, refPriceINR: 42000 },
  microwave: { label: 'Microwave Oven', massGrams: 14500, co2Kg: 145, waterLitres: 5400, refPriceINR: 14000 },
};

export function computeEnvironmentalImpact(params: {
  deviceId?: string;
  brand?: string;
  model?: string;
  priceINR?: number;
  comparison?: string;
}): EnvironmentalImpactResult {
  const key = (params.deviceId || 'smartphone').toLowerCase();
  const base = CATEGORY_BASELINES[key] || CATEGORY_BASELINES.smartphone;

  // Scale slightly with device hardware tier / price (higher storage, larger OLED panels, metals)
  const price = params.priceINR && params.priceINR > 0 ? params.priceINR : base.refPriceINR;
  const priceRatio = price / base.refPriceINR;
  const tierMultiplier = Math.max(0.82, Math.min(1.42, 0.85 + priceRatio * 0.18));

  // Add slight deterministic variance from model string so identical category models stay stable per unit
  const modelKey = `${params.brand || ''} ${params.model || ''}`.trim().toLowerCase();
  let modelFactor = 1.0;
  if (modelKey.includes('pro max') || modelKey.includes('ultra')) modelFactor = 1.12;
  else if (modelKey.includes('pro') || modelKey.includes('plus')) modelFactor = 1.05;
  else if (modelKey.includes('mini') || modelKey.includes('lite') || modelKey.includes('se')) modelFactor = 0.92;

  // Repairing preserves full embodied value; trade-in recovery retains ~85% material impact
  const recoveryFactor = params.comparison === 'replacement_recommended' ? 0.85 : 1.0;

  const combined = tierMultiplier * modelFactor;
  const ewasteGrams = Math.round(base.massGrams * modelFactor);
  const co2Kg = Math.max(5, Math.round(base.co2Kg * combined * recoveryFactor));
  const waterLitres = Math.max(150, Math.round((base.waterLitres * combined * recoveryFactor) / 10) * 10);

  const ewasteDisplay =
    ewasteGrams >= 1000
      ? `${(ewasteGrams / 1000).toFixed(2).replace(/\.00$/, '')} kg`
      : `${ewasteGrams.toLocaleString()} g`;

  return {
    ewasteGrams,
    ewasteDisplay,
    co2Kg,
    waterLitres,
    categoryLabel: base.label,
  };
}
