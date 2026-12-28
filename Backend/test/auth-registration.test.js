const assert = require("node:assert/strict");
const test = require("node:test");
const authController = require("../src/controllers/auth.controller");
const userModel = require("../src/models/user-model");
const ownerModel = require("../src/models/owner-model");

test("duplicate registration returns conflict before checking JWT configuration", async (t) => {
    const previousSecret = process.env.JWT_SECRET;
    const previousEnvironment = process.env.NODE_ENV;
    t.after(() => {
        if (previousSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previousSecret;
        if (previousEnvironment === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = previousEnvironment;
    });

    process.env.NODE_ENV = "development";
    process.env.JWT_SECRET = "weak";

    t.mock.method(userModel, "findOne", async () => ({ _id: "existing-user" }));
    t.mock.method(ownerModel, "findOne", async () => null);

    const response = {
        statusCode: null,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
    };
    let forwardedError;

    await authController.register(
        { body: { email: "existing@example.com" } },
        response,
        (error) => { forwardedError = error; },
    );

    assert.equal(response.statusCode, 409);
    assert.deepEqual(response.body, {
        message: "An account with this email already exists.",
    });
    assert.equal(forwardedError, undefined);
});
