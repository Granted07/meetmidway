export class ExternalApiError extends Error {
  constructor(
    message: string,
    public readonly service: string,
    public readonly status = 502,
    public readonly upstreamStatus?: number
  ) {
    super(message);
    this.name = "ExternalApiError";
  }
}

export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly status: number,
    public readonly expose = true
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function errorResponse(error: unknown, requestId: string) {
  if (error instanceof ExternalApiError) {
    return {
      status: error.status,
      body: {
        error: {
          code: "EXTERNAL_API_ERROR",
          message: error.status === 429
            ? "The map service has reached its limit. Try again later."
            : error.status === 504
              ? "The map service took too long. Please retry."
              : "The map service is temporarily unavailable. Please retry.",
          service: error.service,
          ...(error.upstreamStatus ? { upstreamStatus: error.upstreamStatus } : {}),
          requestId,
        },
      },
    };
  }

  if (error instanceof AppError) {
    return {
      status: error.status,
      body: {
        error: {
          code: error.code,
          message: error.expose ? error.message : "Something went wrong.",
          requestId,
        },
      },
    };
  }

  return {
    status: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message: "Something went wrong.",
        requestId,
      },
    },
  };
}
