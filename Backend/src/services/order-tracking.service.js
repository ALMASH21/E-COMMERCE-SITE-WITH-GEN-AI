function resolveTrackingNumber(status, existingTrackingNumber, submittedTrackingNumber) {
    const trackingNumber = submittedTrackingNumber?.trim() || existingTrackingNumber;
    if (status === "Shipped" && !trackingNumber) {
        const error = new Error("A tracking number is required when shipping an order.");
        error.status = 400;
        throw error;
    }

    return trackingNumber;
}

module.exports = { resolveTrackingNumber };
