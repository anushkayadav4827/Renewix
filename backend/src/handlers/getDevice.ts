import { ZodError } from 'zod';
import { getDeviceById } from '../lib/db';
import { DeviceSchema, Device } from '../lib/schemas';
import { HttpRequest, HttpResponse, ok, notFound, internalError, validationError } from '../lib/responses';

export const handler = async (event: HttpRequest): Promise<HttpResponse> => {
  try {
    const deviceId = event.pathParameters?.deviceId;

    if (!deviceId) {
      return validationError('deviceId path parameter is required');
    }

    const record = await getDeviceById(deviceId);

    if (!record) {
      return notFound(`Device '${deviceId}'`);
    }

    const device: Device = DeviceSchema.parse({
      deviceId: record.deviceId,
      name: record.name,
      icon: record.icon,
      commonSymptoms: record.commonSymptoms,
    });

    return ok({ device });
  } catch (error) {
    if (error instanceof ZodError) {
      console.error('[getDevice] Validation error:', error.errors);
      return validationError('Device data validation failed');
    }
    console.error('[getDevice] Unexpected error:', error);
    return internalError('retrieving device');
  }
};
