// Analytics errors carry an HTTP status so the central Express handler can
// return a safe client message without exposing internal query or model output.
function analyticsError(message, status = 400, details = {}) {
    const error = new Error(message);
    error.status = status;
    if (details.code) error.code = details.code;
    if (details.cause) error.cause = details.cause;
    return error;
}

module.exports = { analyticsError };
