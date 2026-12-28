export class HttpError extends Error {
  constructor(status, title, detail, type = "about:blank", extensions = null) {
    super(detail);
    this.status = status;
    this.title = title;
    this.detail = detail;
    this.type = type;
    this.extensions = extensions;
  }
}

export const problem = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  const databaseStatus =
    error?.code === "23505"
      ? 409
      : ["23503", "23514", "22P02"].includes(error?.code)
        ? 422
        : null;
  const status = Number.isInteger(error?.status)
    ? error.status
    : databaseStatus || 500;
  if (status >= 500) {
    // Keep the client response generic, but leave enough non-sensitive context
    // in the Vercel function log to diagnose database/runtime failures.
    console.error("Unhandled request failure", {
      request_id: req.requestId,
      method: req.method,
      path: req.originalUrl,
      code: error?.code,
      message: error?.message,
    });
  }
  const title =
    error?.title ||
    (status === 400
      ? "Invalid Request"
      : status === 409
        ? "Conflict"
        : status === 422
          ? "Unprocessable Entity"
          : "Internal Server Error");
  res
    .status(status)
    .type("application/problem+json")
    .json({
      ...(error?.extensions && typeof error.extensions === "object"
        ? error.extensions
        : {}),
      type: error?.type || "about:blank",
      title,
      status,
      detail:
        status >= 500
          ? "The server could not complete the request."
          : error.detail ||
            error.message ||
            "The request could not be processed.",
      instance: req.originalUrl,
      request_id: req.requestId,
    });
};

export const notFound = (req, _res, next) =>
  next(
    new HttpError(
      404,
      "Not Found",
      `No route matches ${req.method} ${req.originalUrl}`,
    ),
  );
