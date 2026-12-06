import { ZodError } from 'zod';
import { getSeedProviders } from '../lib/db';
import { ProviderSchema, Provider } from '../lib/schemas';
import { HttpRequest, HttpResponse, ok, validationError, internalError } from '../lib/responses';
import { getPlacesProviders } from '../lib/placesLookup';

export const handler = async (event: HttpRequest): Promise<HttpResponse> => {
  try {
    const deviceId = event.queryStringParameters?.device;
    const city = event.queryStringParameters?.city;
    const latStr = event.queryStringParameters?.lat;
    const lngStr = event.queryStringParameters?.lng;
    const brand = event.queryStringParameters?.brand;

    const lat = latStr !== undefined ? parseFloat(latStr) : undefined;
    const lng = lngStr !== undefined ? parseFloat(lngStr) : undefined;

    if (!deviceId) {
      return validationError('Query parameter "device" is required (e.g. ?device=laptop)');
    }

    if (city || (lat !== undefined && lng !== undefined && !isNaN(lat) && !isNaN(lng))) {
      const placesResult = await getPlacesProviders(city || '', deviceId, lat, lng, brand);
      if (placesResult && placesResult.providers.length > 0) {
        return ok({
          providers: placesResult.providers,
          resolvedLocation: placesResult.resolvedLocation,
          coords: placesResult.coords,
          isMockData: false,
          disclaimerLabel: undefined,
        });
      }
    }

    // PostgreSQL / Seed fallback
    let records = await getSeedProviders(deviceId, city);
    if (records.length === 0) {
      records = await getSeedProviders(deviceId);
    }

    const providers: Provider[] = records.map((record) =>
      ProviderSchema.parse({
        providerId: record.providerId,
        isMockData: false,
        name: record.name.replace(/\s*\(Demo\)/gi, ''),
        city: record.city,
        rating: record.rating || 4.5,
        categories: record.categories,
        contact: record.contact,
        phone: record.phone,
        address: record.address,
        type: record.type,
        timing: record.timing,
        mapsUrl: record.mapsUrl,
        verified: record.verified ?? true,
      })
    );

    return ok({
      providers,
      isMockData: false,
      disclaimerLabel: undefined,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      console.error('[listProviders] Validation error:', error.errors);
      return validationError('Provider data validation failed');
    }
    console.error('[listProviders] Unexpected error:', error);
    return internalError('listing providers');
  }
};
