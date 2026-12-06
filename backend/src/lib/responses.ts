export interface HttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export interface HttpRequest {
  body?: string | Record<string, any>;
  headers?: Record<string, any>;
  pathParameters?: Record<string, string | undefined>;
  queryStringParameters?: Record<string, any>;
  rawPath?: string;
}

export interface SuccessResponse<T = unknown> {
  success: true;
  data: T;
}

export interface ErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
  };
}

export type ApiResponse<T = unknown> = SuccessResponse<T> | ErrorResponse;

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': process.env.CORS_ORIGIN || '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Guest-Id',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
};

export function ok<T>(data: T, statusCode = 200): HttpResponse {
  const body: SuccessResponse<T> = { success: true, data };
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };
}

export function err(
  code: string,
  message: string,
  statusCode = 400
): HttpResponse {
  const body: ErrorResponse = { success: false, error: { code, message } };
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };
}

export function notFound(resource: string): HttpResponse {
  return err('NOT_FOUND', `${resource} not found`, 404);
}

export function unauthorized(): HttpResponse {
  return err('UNAUTHORIZED', 'Missing or invalid authentication token', 401);
}

export function validationError(message: string): HttpResponse {
  return err('VALIDATION_ERROR', message, 400);
}

export function internalError(context: string): HttpResponse {
  return err('INTERNAL_ERROR', `An internal error occurred while ${context}`, 500);
}
