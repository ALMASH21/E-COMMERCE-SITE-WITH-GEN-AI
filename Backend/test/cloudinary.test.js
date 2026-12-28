const test = require("node:test");
const assert = require("node:assert/strict");
const cloudinary = require("cloudinary").v2;
const cloudinaryService = require("../src/services/cloudinary.service");

const ENV_KEYS = [
    "NODE_ENV",
    "CLOUDINARY_CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET",
];
const DATA_URL = `data:image/png;base64,${Buffer.from("fake-png-bytes").toString("base64")}`;

async function withEnv(values, fn) {
    const previous = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
    for (const key of ENV_KEYS) {
        if (values[key] === undefined) delete process.env[key];
        else process.env[key] = values[key];
    }
    try {
        return await fn();
    } finally {
        for (const key of ENV_KEYS) {
            if (previous[key] === undefined) delete process.env[key];
            else process.env[key] = previous[key];
        }
    }
}

async function withUploaderStubs({ upload, destroy }, fn) {
    const originalUpload = cloudinary.uploader.upload;
    const originalDestroy = cloudinary.uploader.destroy;
    if (upload) cloudinary.uploader.upload = upload;
    if (destroy) cloudinary.uploader.destroy = destroy;
    try {
        return await fn();
    } finally {
        cloudinary.uploader.upload = originalUpload;
        cloudinary.uploader.destroy = originalDestroy;
    }
}

const CONFIGURED_ENV = {
    NODE_ENV: "production",
    CLOUDINARY_CLOUD_NAME: "demo-cloud",
    CLOUDINARY_API_KEY: "demo-key",
    CLOUDINARY_API_SECRET: "demo-secret",
};

test("hosted URLs and empty values pass through without Cloudinary", async () => {
    await withEnv({}, async () => {
        assert.deepEqual(await cloudinaryService.storeProductImage("https://example.com/a.jpg"), {
            url: "https://example.com/a.jpg",
            publicId: null,
        });
        assert.deepEqual(await cloudinaryService.storeProductImage(""), {
            url: "",
            publicId: null,
        });
    });
});

test("gallery data URLs stay inline in development when Cloudinary is not configured", async () => {
    await withEnv({ NODE_ENV: "development" }, async () => {
        assert.equal(cloudinaryService.isCloudinaryConfigured(), false);
        assert.deepEqual(await cloudinaryService.storeProductImage(DATA_URL), {
            url: DATA_URL,
            publicId: null,
        });
    });
});

test("production rejects gallery uploads when Cloudinary keys are missing", async () => {
    await withEnv({ NODE_ENV: "production" }, async () => {
        await assert.rejects(cloudinaryService.storeProductImage(DATA_URL), (error) => {
            assert.equal(error.status, 503);
            assert.match(error.message, /CLOUDINARY_CLOUD_NAME/);
            assert.match(error.message, /CLOUDINARY_API_KEY/);
            assert.match(error.message, /CLOUDINARY_API_SECRET/);
            return true;
        });
    });
});

test("uploads gallery images to Cloudinary when keys are configured", async () => {
    const calls = [];
    await withEnv(CONFIGURED_ENV, async () => {
        assert.equal(cloudinaryService.isCloudinaryConfigured(), true);
        await withUploaderStubs({
            upload: async (source, options) => {
                calls.push({ source, options });
                return {
                    secure_url: "https://res.cloudinary.com/demo-cloud/image/upload/v1/fasgifts/products/abc.jpg",
                    public_id: "fasgifts/products/abc",
                };
            },
        }, async () => {
            const stored = await cloudinaryService.storeProductImage(DATA_URL);
            assert.deepEqual(stored, {
                url: "https://res.cloudinary.com/demo-cloud/image/upload/v1/fasgifts/products/abc.jpg",
                publicId: "fasgifts/products/abc",
            });
        });
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].source, DATA_URL);
    assert.equal(calls[0].options.folder, "fasgifts/products");
    assert.equal(calls[0].options.resource_type, "image");
    assert.equal(calls[0].options.transformation[0].width, 1200);
    assert.equal(calls[0].options.transformation[0].crop, "limit");
});

test("Cloudinary upload failures surface as 502 errors", async () => {
    await withEnv(CONFIGURED_ENV, async () => {
        await withUploaderStubs({
            upload: async () => { throw new Error("network down"); },
        }, async () => {
            await assert.rejects(cloudinaryService.uploadProductImage(DATA_URL), (error) => {
                assert.equal(error.status, 502);
                assert.equal(error.message, "Image upload failed. Please try again.");
                return true;
            });
        });
    });
});

test("deletes Cloudinary images by public id and swallows failures", async () => {
    const calls = [];
    await withEnv(CONFIGURED_ENV, async () => {
        await withUploaderStubs({
            destroy: async (publicId, options) => {
                calls.push({ publicId, options });
                return { result: "ok" };
            },
        }, async () => {
            assert.equal(await cloudinaryService.deleteProductImage("fasgifts/products/abc"), true);
        });
        assert.deepEqual(calls[0], {
            publicId: "fasgifts/products/abc",
            options: { resource_type: "image", invalidate: true },
        });
        assert.equal(await cloudinaryService.deleteProductImage(null), false);
    });

    const originalWarn = console.warn;
    console.warn = () => {};
    try {
        await withEnv(CONFIGURED_ENV, async () => {
            await withUploaderStubs({
                destroy: async () => { throw new Error("not found"); },
            }, async () => {
                assert.equal(await cloudinaryService.deleteProductImage("fasgifts/products/missing"), false);
            });
        });
    } finally {
        console.warn = originalWarn;
    }
});
