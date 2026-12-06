import { ZodError } from 'zod';
import { getSession } from '../lib/db';
import { resolveRequestUserId } from '../lib/firebaseVerify';
import { DiagnosisSessionSchema } from '../lib/schemas';
import { HttpRequest, HttpResponse, ok, notFound, internalError, validationError, unauthorized } from '../lib/responses';

export const handler = async (event: HttpRequest): Promise<HttpResponse> => {
  try {
    let userId: string;
    try {
      userId = await resolveRequestUserId(event.headers || {});
    } catch {
      return unauthorized();
    }

    const sessionId = event.pathParameters?.id;
    if (!sessionId) {
      return validationError('sessionId path parameter is required');
    }

    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!UUID_RE.test(sessionId)) {
      return validationError('sessionId must be a valid UUID v4');
    }

    const record = await getSession(userId, sessionId);
    if (!record) {
      return notFound(`Diagnosis session '${sessionId}'`);
    }

    const session = DiagnosisSessionSchema.parse({
      sessionId: record.sessionId,
      deviceId: record.deviceId,
      problemText: record.problemText,
      answers: record.answers ?? {},
      status: record.status,
      result: record.result,
      createdAt: record.createdAt,
    });

    return ok({ session });
  } catch (error) {
    if (error instanceof ZodError) {
      return validationError('Session data is malformed');
    }
    console.error('[getDiagnosis] Unexpected error:', error);
    return internalError('retrieving diagnosis session');
  }
};
