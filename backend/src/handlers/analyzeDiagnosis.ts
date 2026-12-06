import { ZodError } from 'zod';
import {
  getSession,
  saveSession,
  getDeviceById,
  getRuleById,
  getRepairData,
  RepairDataRecord,
} from '../lib/db';
import { resolveRequestUserId } from '../lib/firebaseVerify';
import { AnalyzeDiagnosisRequestSchema, DiagnosticQuestion } from '../lib/schemas';
import { HttpRequest, HttpResponse, ok, notFound, internalError, validationError, unauthorized } from '../lib/responses';
import { checkAnswersForDanger } from '../lib/dangerousSymptomCheck';
import { getDiagnosisFromAI } from '../lib/llmClient';
import { computeRepairabilityScore, RepairabilityInput } from '../lib/repairabilityEngine';
import { computeRepairVsReplace, RepairVsReplaceInput } from '../lib/repairVsReplaceEngine';
import { getLivePrice } from '../lib/pricingLookup';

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

    const parseResult = AnalyzeDiagnosisRequestSchema.safeParse(body);
    if (!parseResult.success) {
      return validationError(parseResult.error.issues.map((i) => i.message).join('; '));
    }

    const { sessionId, answers, deviceAgeYears } = parseResult.data;

    const sessionRecord = await getSession(userId, sessionId);
    if (!sessionRecord) {
      return notFound(`Diagnosis session '${sessionId}'`);
    }

    if (sessionRecord.status !== 'IN_PROGRESS') {
      return validationError(`Session '${sessionId}' is already ${sessionRecord.status}`);
    }

    const deviceId = sessionRecord.deviceId;
    const ruleId = sessionRecord.ruleId || '';
    const problemText = sessionRecord.problemText;

    const deviceRecord = await getDeviceById(deviceId);
    if (!deviceRecord) {
      return internalError('loading device data');
    }

    const rule = await getRuleById(deviceId, ruleId);
    if (!rule) {
      return internalError(`loading rule data for ${ruleId}`);
    }

    // Safety Check (Deterministic before AI)
    const dangerCheck = checkAnswersForDanger(answers, rule.dangerousFlags);
    if (dangerCheck.isDangerous) {
      const failedResult = {
        safetyWarning: true,
        safetyMessage: dangerCheck.safetyMessage,
      };

      await saveSession({
        ...sessionRecord,
        answers,
        status: 'FAILED',
        result: failedResult,
      });

      return ok(failedResult);
    }

    const brand = sessionRecord.intakeData?.brand || deviceRecord.name.split(' ')[0];
    const model = sessionRecord.intakeData?.model || deviceRecord.name;
    const purchasePrice = Number(sessionRecord.intakeData?.purchasePriceINR) || 0;
    const livePrice = await getLivePrice(brand, model, purchasePrice);

    const possibleIssuesOptions: Array<{
      id: string;
      label: string;
      pricingData: {
        replacementMinINR: number;
        replacementMaxINR?: number;
        repairMinINR: number;
        repairMaxINR: number;
        source: 'live' | 'cache' | 'category_average';
      };
      arbitrationResult: any;
      repairData: RepairDataRecord;
    }> = [];

    if (rule.possibleIssues && rule.possibleIssues.length > 0) {
      for (const issueId of rule.possibleIssues) {
        const repairData = await getRepairData(deviceId, issueId);
        if (repairData) {
          let replacementMinINR = repairData.replacementCostMinINR;
          let replacementMaxINR = repairData.replacementCostMaxINR;
          let source: 'live' | 'cache' | 'category_average' = 'category_average';

          if (livePrice) {
            replacementMinINR = livePrice.minINR;
            replacementMaxINR = livePrice.maxINR;
            source = livePrice.source;
          }

          const pricingData = {
            replacementMinINR,
            replacementMaxINR,
            repairMinINR: repairData.repairCostMinINR,
            repairMaxINR: repairData.repairCostMaxINR,
            source,
          };

          const arbitrationInput: RepairVsReplaceInput = {
            repairCostMinINR: repairData.repairCostMinINR,
            repairCostMaxINR: repairData.repairCostMaxINR,
            replacementCostMinINR: pricingData.replacementMinINR,
            replacementCostMaxINR: pricingData.replacementMaxINR || pricingData.replacementMinINR,
            partsAvailability: repairData.partsAvailability,
            priorRepairs: sessionRecord.intakeData?.priorRepairs || 'NONE',
            warrantyStatus: sessionRecord.intakeData?.warrantyStatus || 'OUT_OF_WARRANTY',
            expectedRemainingUsabilityYears: repairData.expectedRemainingUsabilityYears,
            purchasePriceINR: purchasePrice,
          };

          const arbitrationResult = computeRepairVsReplace(arbitrationInput);

          possibleIssuesOptions.push({
            id: repairData.issueId,
            label: repairData.issueLabel,
            pricingData,
            arbitrationResult,
            repairData,
          });
        }
      }
    }

    const generatedQuestions = (sessionRecord.generatedQuestions as DiagnosticQuestion[]) || [];
    const allQuestions = [...rule.questions, ...generatedQuestions];

    const questionsAndAnswers = allQuestions.map((q) => ({
      question: q.text,
      answer: answers[q.id] ?? false,
    }));

    const totalQuestionsAsked = allQuestions.length;
    const forceComplete = totalQuestionsAsked >= 10 || !!sessionRecord.usedFallbackQuestions;

    const aiOutput = await getDiagnosisFromAI({
      device: deviceRecord.name,
      problemText,
      ruleSymptom: rule.symptomLabel,
      questionsAndAnswers,
      intakeData: sessionRecord.intakeData,
      possibleIssues: possibleIssuesOptions,
      forceComplete,
    });

    const isFallback = aiOutput.result?.primaryIssue === 'Analysis Unavailable';

    if (aiOutput.status === 'NEEDS_INFO') {
      const newGeneratedQuestions = aiOutput.newQuestions || [];
      const updatedGeneratedQuestions = [...generatedQuestions, ...newGeneratedQuestions];

      await saveSession({
        ...sessionRecord,
        answers,
        totalQuestionsAsked: rule.questions.length + updatedGeneratedQuestions.length,
        generatedQuestions: updatedGeneratedQuestions,
      });

      return ok({
        status: 'NEEDS_INFO',
        newQuestions: newGeneratedQuestions,
      });
    }

    const llmResult = aiOutput.result;
    if (!llmResult) {
      return internalError('AI output missing result');
    }

    const primaryIssue = { issue: llmResult.primaryIssue, reason: llmResult.reason };

    let chosenOption = possibleIssuesOptions.find((o) => o.id === (llmResult as any).primaryIssueId);
    if (!chosenOption && possibleIssuesOptions.length > 0) {
      chosenOption = possibleIssuesOptions[0];
    }

    let fallbackIssueLabel = primaryIssue.issue;
    if (chosenOption) {
      fallbackIssueLabel = chosenOption.label;
    }

    let engineScoreData: any = {};
    if (chosenOption) {
      const repairData = chosenOption.repairData;

      const repairabilityInput: RepairabilityInput = {
        partsAvailability: repairData.partsAvailability,
        repairComplexity: repairData.repairComplexity,
        repairCostMinINR: repairData.repairCostMinINR,
        repairCostMaxINR: repairData.repairCostMaxINR,
        replacementCostMinINR: chosenOption.pricingData.replacementMinINR,
        replacementCostMaxINR: chosenOption.pricingData.replacementMaxINR ?? chosenOption.pricingData.replacementMinINR,
        expectedRemainingUsabilityYears: repairData.expectedRemainingUsabilityYears,
        deviceAgeYears: sessionRecord.intakeData?.ageYears ?? deviceAgeYears ?? 2,
        priorRepairs: sessionRecord.intakeData?.priorRepairs || 'NONE',
      };

      const repairabilityResult = computeRepairabilityScore(repairabilityInput);

      if (repairabilityResult.success) {
        engineScoreData = {
          score: repairabilityResult.score,
          scoreBreakdown: repairabilityResult.breakdown,
          scoreBand: repairabilityResult.scoreBand,
          comparison: chosenOption.arbitrationResult?.decision || 'neutral',
          confidence: 'high',
          repairCostRange: { minINR: repairData.repairCostMinINR, maxINR: repairData.repairCostMaxINR },
          replacementCostRange: {
            minINR: chosenOption.pricingData.replacementMinINR,
            maxINR: chosenOption.pricingData.replacementMaxINR,
          },
          isLivePrice: chosenOption.pricingData.source !== 'category_average',
          repairCostPerYear: chosenOption.arbitrationResult?.repairCostPerYear,
          replaceCostPerYear: chosenOption.arbitrationResult?.replaceCostPerYear,
          priorRepairsPenalty:
            repairabilityInput.priorRepairs === '1'
              ? '10% reduction'
              : repairabilityInput.priorRepairs === '2+'
              ? '20% reduction'
              : null,
        };
      }
    }

    const finalResult = {
      likelyIssue: primaryIssue.issue,
      likelyIssueLabel: fallbackIssueLabel,
      likelyIssueReason: primaryIssue.reason,
      otherPossibleCauses: [],
      safetyWarning: !!llmResult.safetyWarning,
      safetyMessage: llmResult.safetyWarning || undefined,
      debate: llmResult.debate,
      ...engineScoreData,
    };

    const cleanResult = JSON.parse(JSON.stringify(finalResult));

    await saveSession({
      ...sessionRecord,
      answers,
      status: 'COMPLETE',
      totalQuestionsAsked,
      usedFallbackQuestions: isFallback,
      result: cleanResult,
    });

    return ok(cleanResult);
  } catch (error) {
    if (error instanceof ZodError) {
      return validationError(error.issues.map((i) => i.message).join('; '));
    }
    console.error('[analyzeDiagnosis] Unexpected error:', error);
    return internalError('analyzing diagnosis');
  }
};
