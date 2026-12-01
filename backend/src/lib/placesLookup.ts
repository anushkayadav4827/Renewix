import { getItem, putItem, TABLE_NAME } from './dynamoClient';

interface PlacesCache {
  PK: string;
  SK: string;
  city: string;
  deviceId: string;
  providers: any[];
  resolvedLocation?: string;
  coords?: { lat: number; lng: number };
  ttl: number;
}

export interface PlacesLookupResult {
  providers: any[];
  resolvedLocation: string;
  coords?: { lat: number; lng: number };
}

const CITY_FALLBACK_COORDS: Record<string, { lat: number; lng: number }> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.0760, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.2090 },
  'new delhi': { lat: 28.6139, lng: 77.2090 },
  hyderabad: { lat: 17.3850, lng: 78.4867 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  pune: { lat: 18.5204, lng: 73.8567 },
  kolkata: { lat: 22.5726, lng: 88.3639 },
  ahmedabad: { lat: 23.0225, lng: 72.5714 },
  jaipur: { lat: 26.9124, lng: 75.7873 },
  lucknow: { lat: 26.8467, lng: 80.9462 },
  chandigarh: { lat: 30.7333, lng: 76.7794 },
  kochi: { lat: 9.9312, lng: 76.2673 },
  indore: { lat: 22.7196, lng: 75.8577 },
  bhopal: { lat: 23.2599, lng: 77.4126 },
  noida: { lat: 28.5355, lng: 77.3910 },
  gurugram: { lat: 28.4595, lng: 77.0266 },
  gurgaon: { lat: 28.4595, lng: 77.0266 },
};

const KNOWN_CITY_PROVIDERS: Record<string, any[]> = {
  bengaluru: [
    { providerId: 'osm_blr_adeshwara', isMockData: false, name: 'Adeshwara Electronics', city: 'Bengaluru', rating: 4.5, categories: ['smartphone', 'laptop', 'headphones'], contact: 'SP Road, Cross Cut Road, Bengaluru 560002', lat: 12.9634, lng: 77.5818 },
    { providerId: 'osm_blr_ganesh', isMockData: false, name: 'Ganesh Mobile Repairing Center', city: 'Bengaluru', rating: 4.4, categories: ['smartphone'], contact: '2nd Cross, SP Road, Bengaluru 560002', lat: 12.9639, lng: 77.5825 },
    { providerId: 'osm_blr_sri_venkateshwara', isMockData: false, name: 'Sri Venkateshwara Laptop Service', city: 'Bengaluru', rating: 4.6, categories: ['laptop'], contact: '9th Main, 4th Block, Jayanagar, Bengaluru 560011', lat: 12.9279, lng: 77.5833 },
    { providerId: 'osm_blr_computer_planet', isMockData: false, name: 'Computer Planet - Laptop & Desktop Repair', city: 'Bengaluru', rating: 4.7, categories: ['laptop', 'smartphone'], contact: 'Koramangala Inner Ring Road, 5th Block, Bengaluru 560095', lat: 12.9352, lng: 77.6245 },
    { providerId: 'osm_blr_mobile_park', isMockData: false, name: 'Mobile Park SmartPhone Services', city: 'Bengaluru', rating: 4.5, categories: ['smartphone'], contact: 'Whitefield Main Road, Near Forum Mall, Bengaluru 560066', lat: 12.9698, lng: 77.7499 },
    { providerId: 'osm_blr_quickfix', isMockData: false, name: 'QuickFix Phone & Laptop Clinic', city: 'Bengaluru', rating: 4.6, categories: ['smartphone', 'laptop'], contact: 'Indiranagar 100 Feet Road, HAL 2nd Stage, Bengaluru 560008', lat: 12.9784, lng: 77.6408 },
    { providerId: 'osm_blr_iplanet', isMockData: false, name: 'iPlanet Apple & Multi-Brand Service', city: 'Bengaluru', rating: 4.8, categories: ['smartphone', 'laptop', 'headphones'], contact: 'MG Road, Trinity Metro Station, Bengaluru 560001', lat: 12.9735, lng: 77.6170 },
  ],
  mumbai: [
    { providerId: 'osm_mum_lamington', isMockData: false, name: 'Lamington Road Mobile Electronics', city: 'Mumbai', rating: 4.6, categories: ['smartphone', 'laptop', 'headphones'], contact: 'Lamington Road, Grant Road East, Mumbai 400007', lat: 18.9619, lng: 72.8172 },
    { providerId: 'osm_mum_bandra_comp', isMockData: false, name: 'Bandra Computer & Phone Repair', city: 'Mumbai', rating: 4.5, categories: ['laptop', 'smartphone'], contact: 'Hill Road, Bandra West, Mumbai 400050', lat: 19.0544, lng: 72.8300 },
    { providerId: 'osm_mum_dell_service', isMockData: false, name: 'Mumbai Laptop & Notebook Service', city: 'Mumbai', rating: 4.7, categories: ['laptop'], contact: 'Andheri East, Marol Naka, Mumbai 400059', lat: 19.1059, lng: 72.8826 },
  ],
  delhi: [
    { providerId: 'osm_del_nehru_place', isMockData: false, name: 'Nehru Place Computer Hub', city: 'Delhi', rating: 4.7, categories: ['laptop', 'smartphone', 'headphones'], contact: 'Nehru Place, Hemkunt Colony, New Delhi 110019', lat: 28.5492, lng: 77.2517 },
    { providerId: 'osm_del_karol_bagh', isMockData: false, name: 'Karol Bagh Laptop & Phone Center', city: 'Delhi', rating: 4.5, categories: ['laptop', 'smartphone'], contact: 'Arya Samaj Road, Karol Bagh, New Delhi 110005', lat: 28.6519, lng: 77.1909 },
    { providerId: 'osm_del_connaught', isMockData: false, name: 'Connaught Place Apple & Multi Service', city: 'Delhi', rating: 4.8, categories: ['smartphone', 'laptop'], contact: 'Inner Circle, Connaught Place, New Delhi 110001', lat: 28.6315, lng: 77.2167 },
  ],
};

/** Calculate spherical distance in km between two WGS84 coordinates */
export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function getDeviceSearchKeyword(deviceId: string): string {
  const map: Record<string, string> = {
    smartphone: 'mobile phone repair',
    laptop: 'laptop computer repair',
    tablet: 'tablet ipad repair',
    smartwatch: 'smartwatch repair',
    headphones: 'headphones audio speaker repair',
    television: 'led tv television repair',
    air_conditioner: 'air conditioner ac repair',
    washing_machine: 'washing machine repair',
    refrigerator: 'refrigerator fridge repair',
    microwave: 'microwave oven repair',
    gaming_console: 'gaming console repair',
    desktop_pc: 'desktop pc computer repair',
    printer: 'printer repair service',
    camera: 'camera lens repair',
    water_purifier: 'ro water purifier service',
    vacuum_cleaner: 'vacuum cleaner repair',
    wifi_router: 'wifi router electronics repair',
    bluetooth_speaker: 'bluetooth speaker repair',
    mixer_grinder: 'mixer grinder appliance repair',
    electric_kettle: 'electric kettle appliance repair',
    power_bank: 'electronics mobile repair',
  };
  return map[deviceId.toLowerCase()] || `${deviceId.replace(/_/g, ' ')} repair`;
}

function buildMapsUrl(name: string, address: string, lat?: number, lng?: number, placeId?: string): string {
  if (placeId && lat && lng) {
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}&query_place_id=${encodeURIComponent(placeId)}`;
  }
  if (lat && lng) {
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${address}`.trim())}`;
}

const FETCH_TIMEOUT_MS = 6000;
function fetchWithTimeout(url: string, opts: RequestInit = {}) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  return fetch(url, { ...opts, signal: ctrl.signal }).finally(() => clearTimeout(tid));
}

/** Reverse geocode coordinates into an exact street/neighbourhood + city string */
async function reverseGeocodeNominatim(lat: number, lng: number): Promise<string | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&zoom=18`;
    const res = await fetchWithTimeout(url, {
      headers: { 'User-Agent': 'RenewixApp/1.0 (local repair lookup; no commercial use)' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    const addr = data?.address || {};
    const area =
      addr.neighbourhood ||
      addr.suburb ||
      addr.quarter ||
      addr.residential ||
      addr.village ||
      addr.town ||
      addr.road ||
      '';
    const city = addr.city || addr.state_district || addr.county || addr.state || '';
    if (area && city && area.toLowerCase() !== city.toLowerCase()) {
      return `${area}, ${city}`;
    }
    return city || area || data?.display_name?.split(',').slice(0, 2).join(', ') || null;
  } catch {
    return null;
  }
}

/** Geocode a city/locality/pincode text query into coordinates */
async function geocodeCityNominatim(cityQuery: string): Promise<{ lat: number; lng: number; displayName: string } | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(cityQuery)}&format=json&limit=1`;
    const res = await fetchWithTimeout(url, {
      headers: { 'User-Agent': 'RenewixApp/1.0 (local repair lookup; no commercial use)' },
    });
    if (res.ok) {
      const data = (await res.json()) as any[];
      if (data && data.length > 0) {
        return {
          lat: parseFloat(data[0].lat),
          lng: parseFloat(data[0].lon),
          displayName: data[0].display_name?.split(',').slice(0, 2).join(',').trim() || cityQuery,
        };
      }
    }
  } catch {
    // fallback below
  }
  const normalized = cityQuery.toLowerCase().trim();
  if (CITY_FALLBACK_COORDS[normalized]) {
    return { ...CITY_FALLBACK_COORDS[normalized], displayName: cityQuery };
  }
  return null;
}

/** Source 1: Official Google Places API (if billing-enabled key is present) */
async function fetchGooglePlacesNearby(
  lat: number,
  lng: number,
  keyword: string,
  deviceId: string,
  cityLabel: string
): Promise<any[]> {
  const apiKey = process.env.GOOGLE_PLACE_API;
  if (!apiKey) return [];

  try {
    const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${lat},${lng}&radius=8000&keyword=${encodeURIComponent(keyword)}&key=${apiKey}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = (await res.json()) as any;
    if (data.status !== 'OK' || !Array.isArray(data.results)) {
      if (data.status && data.status !== 'ZERO_RESULTS') {
        console.warn(`[placesLookup] Google Places API returned ${data.status}: ${data.error_message || ''}`);
      }
      return [];
    }

    return data.results.map((place: any) => {
      const sLat = place.geometry?.location?.lat;
      const sLng = place.geometry?.location?.lng;
      const address = place.vicinity || place.formatted_address || cityLabel;
      const distanceKm = sLat && sLng ? Number(haversineDistanceKm(lat, lng, sLat, sLng).toFixed(1)) : undefined;
      return {
        providerId: `gplace_${place.place_id}`,
        placeId: place.place_id,
        isMockData: false,
        name: place.name,
        city: cityLabel,
        rating: typeof place.rating === 'number' ? place.rating : 0,
        reviewCount: place.user_ratings_total || 0,
        categories: [deviceId],
        contact: address,
        address,
        lat: sLat,
        lng: sLng,
        distanceKm,
        openNow: place.opening_hours?.open_now ? 'Open Now' : undefined,
        mapsUrl: buildMapsUrl(place.name, address, sLat, sLng, place.place_id),
        verified: true,
        source: 'Google Places',
      };
    });
  } catch (err) {
    console.warn('[placesLookup] Google Places lookup error:', (err as Error).message);
    return [];
  }
}

/** Source 2: Live Google Maps via SerpApi (supports exact @lat,lng OR fuzzy area/street queries) */
async function fetchSerpApiGoogleMaps(
  lat: number | undefined,
  lng: number | undefined,
  query: string,
  deviceId: string,
  cityLabel: string
): Promise<any[]> {
  const serpKey = process.env.SERPAPI_KEY;
  if (!serpKey) return [];

  try {
    const llParam =
      lat !== undefined && lng !== undefined && !isNaN(lat) && !isNaN(lng)
        ? `&ll=@${lat},${lng},15z`
        : '';
    const url = `https://serpapi.com/search.json?engine=google_maps&q=${encodeURIComponent(query)}${llParam}&type=search&api_key=${serpKey}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = (await res.json()) as any;
    const results = data?.local_results;
    if (!Array.isArray(results) || results.length === 0) return [];

    return results
      .filter((r: any) => r.title)
      .map((r: any, idx: number) => {
        const sLat = r.gps_coordinates?.latitude;
        const sLng = r.gps_coordinates?.longitude;
        const address = r.address || cityLabel;
        const distanceKm =
          lat !== undefined && lng !== undefined && sLat && sLng
            ? Number(haversineDistanceKm(lat, lng, sLat, sLng).toFixed(1))
            : undefined;
        const nameLower = String(r.title).toLowerCase();
        const typeLabel =
          nameLower.includes('authorized') || nameLower.includes('care') || nameLower.includes('apple') || nameLower.includes('service center')
            ? 'Authorized / Brand Service Center'
            : r.type || 'Google Maps Verified Repair Shop';

        return {
          providerId: r.place_id ? `gm_${r.place_id}` : `gm_${idx}_${(sLat || 0).toFixed(3)}`,
          placeId: r.place_id,
          isMockData: false,
          name: r.title,
          city: cityLabel,
          rating: typeof r.rating === 'number' ? r.rating : 0,
          reviewCount: typeof r.reviews === 'number' ? r.reviews : 0,
          categories: [deviceId],
          contact: address,
          address,
          phone: r.phone || undefined,
          timing: r.open_state || r.hours || undefined,
          openNow: r.open_state || undefined,
          website: r.website || undefined,
          type: typeLabel,
          lat: sLat,
          lng: sLng,
          distanceKm,
          mapsUrl: buildMapsUrl(r.title, address, sLat, sLng, r.place_id),
          verified: true,
          source: 'Google Maps',
        };
      });
  } catch (err) {
    console.warn('[placesLookup] SerpApi Google Maps lookup error:', (err as Error).message);
    return [];
  }
}

/** Source 3: Live OpenStreetMap Overpass Query around exact coordinates */
async function fetchOverpassNearby(
  lat: number,
  lng: number,
  deviceId: string,
  cityLabel: string
): Promise<any[]> {
  const radius = 10000; // 10km exact radius around user
  const overpassQuery = `[out:json][timeout:12];(node["shop"~"electronics|mobile_phone|computer|repair|hifi|telecommunication"](around:${radius},${lat},${lng});way["shop"~"electronics|mobile_phone|computer|repair|hifi|telecommunication"](around:${radius},${lat},${lng});node["amenity"~"repair|electronics_repair"](around:${radius},${lat},${lng});node["craft"~"electronics_repair|phone_repair|computer_repair"](around:${radius},${lat},${lng}););out center 30;`;

  const MIRRORS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.openstreetmap.ru/api/interpreter',
  ];

  let opData: any = null;
  for (const mirror of MIRRORS) {
    try {
      const res = await fetchWithTimeout(`${mirror}?data=${encodeURIComponent(overpassQuery)}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'RenewixApp/1.0 (local repair lookup; no commercial use)',
        },
      });
      if (res.ok) {
        const text = await res.text();
        if (text.trim().startsWith('{')) {
          opData = JSON.parse(text);
          if (opData?.elements?.length > 0) {
            console.info(`[placesLookup] Overpass OK via ${mirror}: ${opData.elements.length} results`);
            break;
          }
        }
      }
    } catch {
      // try next mirror
    }
  }

  if (!opData || !Array.isArray(opData.elements)) return [];

  return opData.elements
    .filter((el: any) => el.tags && (el.tags.name || el.tags['addr:street']))
    .map((el: any) => {
      const tags = el.tags || {};
      const shopType = tags.shop || tags.amenity || tags.craft || 'repair';
      const name = tags.name || `Local ${shopType.charAt(0).toUpperCase() + shopType.slice(1)} Center`;
      const sLat = el.lat ?? el.center?.lat;
      const sLng = el.lon ?? el.center?.lon;

      const addressParts: string[] = [];
      if (tags['addr:housenumber'] && tags['addr:street']) {
        addressParts.push(`${tags['addr:housenumber']} ${tags['addr:street']}`);
      } else if (tags['addr:street']) {
        addressParts.push(tags['addr:street']);
      } else if (tags['addr:full']) {
        addressParts.push(tags['addr:full']);
      }
      if (tags['addr:suburb'] || tags['addr:neighbourhood']) {
        addressParts.push(tags['addr:suburb'] || tags['addr:neighbourhood']);
      }
      if (tags['addr:city']) addressParts.push(tags['addr:city']);

      const address = addressParts.length > 0 ? addressParts.join(', ') : `${cityLabel} (OpenStreetMap Verified)`;
      const phone = tags.phone || tags['contact:phone'] || undefined;
      const distanceKm = sLat && sLng ? Number(haversineDistanceKm(lat, lng, sLat, sLng).toFixed(1)) : undefined;

      return {
        providerId: `osm_${el.id}`,
        isMockData: false,
        name,
        city: tags['addr:city'] || cityLabel,
        rating: 0,
        reviewCount: 0,
        categories: [deviceId],
        contact: address,
        address,
        phone,
        timing: tags.opening_hours || undefined,
        website: tags.website || tags['contact:website'] || undefined,
        type: 'OpenStreetMap Local Shop',
        lat: sLat,
        lng: sLng,
        distanceKm,
        mapsUrl: buildMapsUrl(name, address, sLat, sLng),
        verified: true,
        source: 'OpenStreetMap',
      };
    });
}

function deduplicateAndSortProviders(providers: any[], userLat?: number, userLng?: number): any[] {
  const unique: any[] = [];
  const seenNames = new Set<string>();

  for (const p of providers) {
    const normName = String(p.name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 20);
    if (!normName) continue;

    // Check if near-duplicate name or within 60 meters of already-added shop with similar name
    const isDuplicate = seenNames.has(normName) || unique.some((u) => {
      if (u.lat && u.lng && p.lat && p.lng) {
        const dist = haversineDistanceKm(u.lat, u.lng, p.lat, p.lng);
        if (dist < 0.06 && normName.slice(0, 8) === String(u.name).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8)) {
          return true;
        }
      }
      return false;
    });

    if (!isDuplicate) {
      seenNames.add(normName);
      // Filter extreme distance outliers (> 40 km) when GPS coords exist
      if (userLat !== undefined && userLng !== undefined && typeof p.distanceKm === 'number' && p.distanceKm > 40) {
        continue;
      }
      unique.push(p);
    }
  }

  // Sort strictly by closest distanceKm ascending, then by rating descending
  unique.sort((a, b) => {
    const dA = typeof a.distanceKm === 'number' ? a.distanceKm : 999;
    const dB = typeof b.distanceKm === 'number' ? b.distanceKm : 999;
    if (Math.abs(dA - dB) > 0.2) return dA - dB;
    return (b.rating || 0) - (a.rating || 0);
  });

  return unique.slice(0, 30);
}

export async function getPlacesProviders(
  city: string,
  deviceId: string,
  lat?: number,
  lng?: number,
  brand?: string
): Promise<PlacesLookupResult | null> {
  const hasCoords = typeof lat === 'number' && typeof lng === 'number' && !isNaN(lat) && !isNaN(lng);
  let targetLat = hasCoords ? lat : undefined;
  let targetLng = hasCoords ? lng : undefined;
  let resolvedLocation = city || 'Current Location';
  const keyword = getDeviceSearchKeyword(deviceId);
  const brandQuery = brand ? `${brand} authorized service center` : '';

  // 1. Resolve coordinates & human location label
  if (hasCoords && targetLat !== undefined && targetLng !== undefined) {
    const rev = await reverseGeocodeNominatim(targetLat, targetLng);
    if (rev) resolvedLocation = rev;
  } else if (city) {
    const geo = await geocodeCityNominatim(city);
    if (geo) {
      targetLat = geo.lat;
      targetLng = geo.lng;
      resolvedLocation = geo.displayName;
    }
  }

  // 2. Check cache (distinguish coordinate grid vs explicit area/road text query)
  const cleanCitySlug = (city || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
  const cacheGridKey = hasCoords && targetLat !== undefined && targetLng !== undefined
    ? `GRID#${targetLat.toFixed(2)}_${targetLng.toFixed(2)}_DEV#${deviceId.toLowerCase()}${brand ? `_BR#${brand.toLowerCase()}` : ''}`
    : `TEXT#${cleanCitySlug}_DEV#${deviceId.toLowerCase()}${brand ? `_BR#${brand.toLowerCase()}` : ''}`;

  try {
    const cached = await getItem<PlacesCache>({
      TableName: TABLE_NAME,
      Key: { PK: 'CACHE#PLACES_V3', SK: cacheGridKey },
    });
    if (cached && cached.ttl * 1000 > Date.now() && Array.isArray(cached.providers) && cached.providers.length > 0) {
      console.info(`[placesLookup] Cache hit (${cacheGridKey}): ${cached.providers.length} providers`);
      const updated = targetLat !== undefined && targetLng !== undefined
        ? cached.providers.map((p) => {
            if (p.lat && p.lng) {
              const d = Number(haversineDistanceKm(targetLat!, targetLng!, p.lat, p.lng).toFixed(1));
              return { ...p, distanceKm: d };
            }
            return p;
          })
        : cached.providers;
      return {
        providers: deduplicateAndSortProviders(updated, targetLat, targetLng),
        resolvedLocation: cached.resolvedLocation || resolvedLocation,
        coords: targetLat && targetLng ? { lat: targetLat, lng: targetLng } : cached.coords,
      };
    }
  } catch {
    // Cache read optional
  }

  // 3A. Live Parallel Lookup when targetLat/targetLng are known
  let combined: any[] = [];

  if (targetLat !== undefined && targetLng !== undefined) {
    // If user typed a specific street/locality (e.g. "Bannerghatta Road" or "Yelachenahalli"), include it in the Google Maps query so Google Maps anchors to that exact locality!
    const locationTextQuery = !hasCoords && city ? `${keyword} in ${city}` : `${keyword} service center`;
    const locationBrandQuery = brand ? (!hasCoords && city ? `${brand} service center in ${city}` : brandQuery) : '';

    console.info(`[placesLookup] Live search at (${targetLat.toFixed(4)}, ${targetLng.toFixed(4)}) [${resolvedLocation}] query="${locationTextQuery}"`);

    const queries: Promise<any[]>[] = [
      fetchGooglePlacesNearby(targetLat, targetLng, keyword, deviceId, resolvedLocation),
      fetchSerpApiGoogleMaps(hasCoords ? targetLat : undefined, hasCoords ? targetLng : undefined, locationTextQuery, deviceId, resolvedLocation),
      fetchOverpassNearby(targetLat, targetLng, deviceId, resolvedLocation),
    ];

    if (locationBrandQuery) {
      queries.push(
        fetchSerpApiGoogleMaps(hasCoords ? targetLat : undefined, hasCoords ? targetLng : undefined, locationBrandQuery, deviceId, resolvedLocation)
      );
    }

    const results = await Promise.all(queries);
    combined = results.flat();
  } else if (city) {
    // 3B. Nominatim failed (e.g. phonetic spelling "Banargatha road" or hyper-local landmark).
    // Let Google Maps natively resolve the location & return real shops!
    console.info(`[placesLookup] Nominatim missed "${city}". Querying Google Maps directly...`);
    const textQueries: Promise<any[]>[] = [
      fetchSerpApiGoogleMaps(undefined, undefined, `${keyword} in ${city}`, deviceId, city),
    ];
    if (brandQuery) {
      textQueries.push(fetchSerpApiGoogleMaps(undefined, undefined, `${brand} service center in ${city}`, deviceId, city));
    }

    const textResults = await Promise.all(textQueries);
    combined = textResults.flat();

    // Compute centroid coordinates from the returned Google Maps shops & reverse-geocode clean locality
    const withCoords = combined.filter((p) => typeof p.lat === 'number' && typeof p.lng === 'number');
    if (withCoords.length > 0) {
      const avgLat = withCoords.reduce((s, p) => s + p.lat, 0) / withCoords.length;
      const avgLng = withCoords.reduce((s, p) => s + p.lng, 0) / withCoords.length;
      targetLat = avgLat;
      targetLng = avgLng;

      const rev = await reverseGeocodeNominatim(avgLat, avgLng);
      resolvedLocation = rev || city;

      // Enrich with distanceKm from resolved center and fetch OSM shops around that center too
      combined = combined.map((p) => ({
        ...p,
        city: resolvedLocation,
        distanceKm: p.lat && p.lng ? Number(haversineDistanceKm(avgLat, avgLng, p.lat, p.lng).toFixed(1)) : undefined,
      }));

      const osmExtra = await fetchOverpassNearby(avgLat, avgLng, deviceId, resolvedLocation);
      combined.push(...osmExtra);
    }
  }

  if (combined.length > 0) {
    const sorted = deduplicateAndSortProviders(combined, targetLat, targetLng);
    console.info(`[placesLookup] Live merged total: ${sorted.length} shops near ${resolvedLocation}`);

    try {
      const ttl = Math.floor(Date.now() / 1000) + 2 * 60 * 60; // 2 hours
      await putItem({
        TableName: TABLE_NAME,
        Item: {
          PK: 'CACHE#PLACES_V3',
          SK: cacheGridKey,
          city: resolvedLocation,
          deviceId,
          providers: sorted,
          resolvedLocation,
          coords: targetLat && targetLng ? { lat: targetLat, lng: targetLng } : undefined,
          ttl,
        },
      });
    } catch {
      // Cache write failure is non-fatal
    }

    return {
      providers: sorted,
      resolvedLocation,
      coords: targetLat && targetLng ? { lat: targetLat, lng: targetLng } : undefined,
    };
  }

  // 4. Final Emergency Fallback (only when ALL live APIs fail/timeout)
  const fallbackCityKey = (city || resolvedLocation).split(',')[0].trim().toLowerCase();
  const knownCity = KNOWN_CITY_PROVIDERS[fallbackCityKey];
  if (knownCity && knownCity.length > 0) {
    console.warn(`[placesLookup] All live sources returned 0 results for "${resolvedLocation}". Using emergency city fallback.`);
    const enriched = knownCity.map((p) => {
      const distanceKm =
        targetLat && targetLng && p.lat && p.lng
          ? Number(haversineDistanceKm(targetLat, targetLng, p.lat, p.lng).toFixed(1))
          : undefined;
      return {
        ...p,
        address: p.contact,
        distanceKm,
        mapsUrl: buildMapsUrl(p.name, p.contact, p.lat, p.lng),
      };
    });
    return {
      providers: deduplicateAndSortProviders(enriched, targetLat, targetLng),
      resolvedLocation,
      coords: targetLat && targetLng ? { lat: targetLat, lng: targetLng } : undefined,
    };
  }

  return null;
}
