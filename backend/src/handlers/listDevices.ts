import { ZodError } from 'zod';
import { getAllDevices } from '../lib/db';
import { DeviceSchema, Device } from '../lib/schemas';
import { HttpRequest, HttpResponse, ok, internalError, validationError } from '../lib/responses';

export const handler = async (_event: HttpRequest): Promise<HttpResponse> => {
  try {
    const records = await getAllDevices();
    const devices: Device[] = records.map((record) =>
      DeviceSchema.parse({
        deviceId: record.deviceId,
        name: record.name,
        icon: record.icon,
        commonSymptoms: record.commonSymptoms,
      })
    );

    return ok({ devices });
  } catch (error) {
    if (error instanceof ZodError) {
      console.error('[listDevices] Validation error:', error.errors);
      return validationError('Device data validation failed');
    }
    console.error('[listDevices] Unexpected error:', error);
    return internalError('listing devices');
  }
};
