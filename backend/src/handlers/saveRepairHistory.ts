import { ZodError } from 'zod';
import { getSession, saveHistoryRecord } from '../lib/db';
import { resolveRequestUserId } from '../lib/firebaseVerify';
import { SaveRepairHistoryRequestSchema } from '../lib/schemas';
import { HttpRequest, HttpResponse, ok, notFound, internalError, validationError, unauthorized } from '../lib/responses';

export const handler = async (event: HttpRequest): Promise<HttpResponse> => {
  try {
    let userId: string;
    try {
      userId = await resolveRequestUserId(event.headers || {});
    } catch {
      return unauthorized();
    }

    let body: unknown;
    try {
      body = typeof event.body === 'string' ? JSON.parse(event.body || '{}') : event.body || {};
    } catch {
      return validationError('Request body must be valid JSON');
    }

    const parseResult = SaveRepairHistoryRequestSchema.safeParse(body);
    if (!parseResult.success) {
      return validationError(parseResult.error.issues.map((i) => i.message).join('; '));
    }

    const { sessionId } = parseResult.data;
    const sessionRecord = await getSession(userId, sessionId);

    if (!sessionRecord) {
      return notFound(`Diagnosis session '${sessionId}'`);
    }

    if (sessionRecord.status !== 'COMPLETE') {
      return validationError(`Session '${sessionId}' is not COMPLETE (status: ${sessionRecord.status})`);
    }

    await saveHistoryRecord({
      userId,
      sessionId: sessionRecord.sessionId,
      deviceId: sessionRecord.deviceId,
      issueId: sessionRecord.result?.likelyIssueLabel || 'Unknown Issue',
      problemText: sessionRecord.problemText,
      score: sessionRecord.result?.score,
      decision: sessionRecord.result?.comparison,
      savedAt: new Date().toISOString(),
    });

    return ok({ message: 'History saved successfully' }, 201);
  } catch (error) {
    if (error instanceof ZodError) {
      return validationError(error.issues.map((i) => i.message).join('; '));
    }
    console.error('[saveRepairHistory] Unexpected error:', error);
    return internalError('saving repair history');
  }
};
