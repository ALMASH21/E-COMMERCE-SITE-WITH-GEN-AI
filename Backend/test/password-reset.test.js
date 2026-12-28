const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const nodemailer = require("nodemailer");
const test = require("node:test");
const authController = require("../src/controllers/auth.controller");
const userModel = require("../src/models/user-model");

const smtpKeys = ["SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "FRONTEND_URL"];

function configureSmtp(t) {
    const previous = Object.fromEntries(smtpKeys.map((key) => [key, process.env[key]]));
    t.after(() => {
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    process.env.SMTP_HOST = "smtp.example.test";
    process.env.SMTP_PORT = "587";
    process.env.SMTP_SECURE = "false";
    process.env.SMTP_USER = "mailer@example.test";
    process.env.SMTP_PASS = "test-password";
    process.env.SMTP_FROM = "FasGifts <mailer@example.test>";
    process.env.FRONTEND_URL = "http://localhost:5173/";
}

function responseRecorder() {
    return {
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
}

test("password reset email uses a hashed expiring token and allows one successful reset", async (t) => {
    configureSmtp(t);
    const account = {
        _id: "507f1f77bcf86cd799439011",
        email: "customer@example.test",
        async save() {},
    };
    let sentMail;
    t.mock.method(nodemailer, "createTransport", () => ({
        async sendMail(mail) {
            sentMail = mail;
        },
    }));
    t.mock.method(userModel, "findOne", (filter) => ({
        select: async () => {
            if (filter.email) return account;
            assert.equal(filter.passwordResetTokenHash, account.passwordResetTokenHash);
            assert.ok(filter.passwordResetExpires.$gt instanceof Date);
            return account;
        },
    }));

    const forgotResponse = responseRecorder();
    await authController.forgotPassword({ body: { email: "Customer@Example.test" } }, forgotResponse, (error) => { throw error; });

    assert.equal(forgotResponse.statusCode, 202);
    assert.match(forgotResponse.body.message, /if an account exists/i);
    assert.equal(sentMail.to, "customer@example.test");
    assert.equal(sentMail.from, "FasGifts <mailer@example.test>");
    assert.match(sentMail.text, /http:\/\/localhost:5173\/reset-password\?token=/);
    const token = sentMail.text.match(/token=([a-f0-9]{64})/)[1];
    assert.notEqual(account.passwordResetTokenHash, token);
    assert.ok(account.passwordResetExpires.getTime() > Date.now());
    assert.ok(account.passwordResetExpires.getTime() <= Date.now() + 30 * 60 * 1000);
    assert.equal(JSON.stringify(forgotResponse.body).includes(token), false);

    const resetResponse = responseRecorder();
    await authController.resetPassword(
        { body: { token, password: "a-new-password-123" } },
        resetResponse,
        (error) => { throw error; },
    );

    assert.equal(resetResponse.statusCode, 200);
    assert.equal(await bcrypt.compare("a-new-password-123", account.password), true);
    assert.equal(account.passwordResetTokenHash, undefined);
    assert.equal(account.passwordResetExpires, undefined);
});

test("password reset reports unavailable when SMTP is not configured without checking accounts", async (t) => {
    const previous = Object.fromEntries(smtpKeys.map((key) => [key, process.env[key]]));
    t.after(() => {
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    for (const key of smtpKeys) delete process.env[key];
    let accountLookup = false;
    t.mock.method(userModel, "findOne", () => {
        accountLookup = true;
        return { select: async () => null };
    });

    const response = responseRecorder();
    let forwardedError;
    await authController.forgotPassword({ body: { email: "customer@example.test" } }, response, (error) => { forwardedError = error; });

    assert.equal(forwardedError.status, 503);
    assert.match(forwardedError.message, /temporarily unavailable/i);
    assert.equal(accountLookup, false);
});

test("failed password reset email clears its stored token", async (t) => {
    configureSmtp(t);
    const account = {
        _id: "507f1f77bcf86cd799439011",
        async save() {},
    };
    let clearedToken = false;
    t.mock.method(nodemailer, "createTransport", () => ({
        async sendMail() {
            throw new Error("SMTP delivery failed");
        },
    }));
    t.mock.method(userModel, "findOne", () => ({ select: async () => account }));
    t.mock.method(userModel, "updateOne", async (filter, update) => {
        assert.equal(filter._id, account._id);
        assert.ok(update.$unset.passwordResetTokenHash);
        clearedToken = true;
    });

    let forwardedError;
    await authController.forgotPassword(
        { body: { email: "customer@example.test" } },
        responseRecorder(),
        (error) => { forwardedError = error; },
    );

    assert.match(forwardedError.message, /SMTP delivery failed/);
    assert.equal(clearedToken, true);
});
