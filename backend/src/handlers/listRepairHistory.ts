import { getHistoryRecords } from '../lib/db';
import { resolveRequestUserId } from '../lib/firebaseVerify';
import { RepairHistoryItemSchema } from '../lib/schemas';
import { HttpRequest, HttpResponse, ok, internalError, unauthorized } from '../lib/responses';

export const handler = async (event: HttpRequest): Promise<HttpResponse> => {
  try {
    let userId: string;
    try {
      userId = await resolveRequestUserId(event.headers || {});
    } catch {
      return unauthorized();
    }

    const records = await getHistoryRecords(userId);
    const history = records.map((record) =>
      RepairHistoryItemSchema.parse({
        sessionId: record.sessionId,
        deviceId: record.deviceId,
        issueId: record.issueId,
        problemText: record.problemText,
        score: record.score,
        decision: record.decision,
        savedAt: record.savedAt,
      })
    );

    return ok({ history });
  } catch (error) {
    console.error('[listRepairHistory] Unexpected error:', error);
    return internalError('listing repair history');
  }
};
