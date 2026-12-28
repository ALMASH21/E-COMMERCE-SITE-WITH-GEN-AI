const cloudinary = require("cloudinary").v2;

// Product images selected from the owner's gallery arrive as base64 data URLs.
// When Cloudinary is configured they are uploaded here and only the hosted
// URL + public id are stored in MongoDB. Without Cloudinary keys, local
// development falls back to keeping the inline data URL (the previous
// behaviour); production refuses inline uploads so images never bloat Mongo.

const DATA_IMAGE_PATTERN = /^data:image\/(png|jpeg|gif|webp);base64,/i;
const REQUIRED_KEYS = [
    "CLOUDINARY_CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET",
];
const UPLOAD_OPTIONS = Object.freeze({
    folder: "fasgifts/products",
    resource_type: "image",
    transformation: [{ width: 1200, height: 1200, crop: "limit", quality: "auto" }],
});

let warnedAboutPartialConfig = false;

function isDataImage(value) {
    return typeof value === "string" && DATA_IMAGE_PATTERN.test(value);
}

function getCloudinaryConfig() {
    const values = {
        CLOUDINARY_CLOUD_NAME: (process.env.CLOUDINARY_CLOUD_NAME || "").trim(),
        CLOUDINARY_API_KEY: (process.env.CLOUDINARY_API_KEY || "").trim(),
        CLOUDINARY_API_SECRET: (process.env.CLOUDINARY_API_SECRET || "").trim(),
    };
    const missing = REQUIRED_KEYS.filter((name) => !values[name]);
    return {
        cloudName: values.CLOUDINARY_CLOUD_NAME,
        apiKey: values.CLOUDINARY_API_KEY,
        apiSecret: values.CLOUDINARY_API_SECRET,
        configured: missing.length === 0,
        missing,
    };
}

function isCloudinaryConfigured() {
    return getCloudinaryConfig().configured;
}

function configureClient(config) {
    cloudinary.config({
        cloud_name: config.cloudName,
        api_key: config.apiKey,
        api_secret: config.apiSecret,
        secure: true,
    });
}

function notConfiguredError(missing) {
    const error = new Error(
        `Image uploads are not configured. Set ${missing.join(", ")} in the backend environment.`
    );
    error.status = 503;
    return error;
}

async function uploadProductImage(dataUrl) {
    const config = getCloudinaryConfig();
    if (!config.configured) throw notConfiguredError(config.missing);

    configureClient(config);

    let result;
    try {
        result = await cloudinary.uploader.upload(dataUrl, UPLOAD_OPTIONS);
    } catch (cause) {
        const error = new Error("Image upload failed. Please try again.");
        error.status = 502;
        error.cause = cause;
        throw error;
    }

    if (!result || !result.secure_url) {
        const error = new Error("Image upload failed. Please try again.");
        error.status = 502;
        throw error;
    }

    return {
        url: result.secure_url,
        publicId: result.public_id || null,
    };
}

async function deleteProductImage(publicId) {
    if (!publicId || typeof publicId !== "string") return false;
    const config = getCloudinaryConfig();
    if (!config.configured) return false;

    configureClient(config);
    try {
        const result = await cloudinary.uploader.destroy(publicId, {
            resource_type: "image",
            invalidate: true,
        });
        return result && result.result === "ok";
    } catch (error) {
        console.warn(`[cloudinary] Could not delete image "${publicId}": ${error.message}`);
        return false;
    }
}

/**
 * Resolve the image value to persist for a product.
 *
 * - HTTPS URLs and empty values pass through unchanged.
 * - Gallery data URLs are uploaded to Cloudinary when it is configured.
 * - In development without keys the data URL is kept inline (old behaviour).
 * - In production without keys the request fails with 503.
 */
async function storeProductImage(image) {
    if (!isDataImage(image)) {
        return { url: image, publicId: null };
    }

    const config = getCloudinaryConfig();
    if (!config.configured) {
        if (process.env.NODE_ENV === "production") {
            throw notConfiguredError(config.missing);
        }
        if (config.missing.length < REQUIRED_KEYS.length && !warnedAboutPartialConfig) {
            warnedAboutPartialConfig = true;
            console.warn(
                `[cloudinary] Partial configuration; images stay inline until all keys are set. Missing: ${config.missing.join(", ")}`
            );
        }
        return { url: image, publicId: null };
    }

    const uploaded = await uploadProductImage(image);
    return { url: uploaded.url, publicId: uploaded.publicId };
}

module.exports = {
    isDataImage,
    isCloudinaryConfigured,
    getCloudinaryConfig,
    uploadProductImage,
    deleteProductImage,
    storeProductImage,
};
