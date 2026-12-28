const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const axios = require("axios");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const userModel = require("../models/user-model");
const ownerModel = require("../models/owner-model");

const TOKEN_COOKIE = "token";
const TOKEN_LIFETIME = "7d";

function getJwtSecret() {
    const secret = process.env.JWT_SECRET;
    if (process.env.NODE_ENV === "test" && secret) return secret;
    if (!secret) {
        const error = new Error("JWT_SECRET must be configured before authentication can be used.");
        error.status = 500;
        throw error;
    }
    if (/development|aurel-2025|secret-key/i.test(secret) || secret.length < 32) {
        const error = new Error("JWT_SECRET is too weak. Configure a random secret of at least 32 characters.");
        error.status = 500;
        throw error;
    }
    return secret;
}

function publicAccount(account) {
    const publicUser = {
        id: account._id,
        fullname: account.fullname,
        email: account.email,
        role: account.role,
        picture: account.picture || "",
    };
    if (account.role === "customer") {
        Object.assign(publicUser, {
            phoneNo: account.phoneNo,
            preferences: account.preferences,
            addresses: account.addresses || [],
            wishlist: account.wishlist || [],
            createdAt: account.createdAt,
        });
    }
    return publicUser;
}

function authCookieOptions() {
    const isProduction = process.env.NODE_ENV === "production";
    return {
        httpOnly: true,
        // The production frontend and API live on different sites, so the auth
        // cookie must be SameSite=None; Secure to be sent on credentialed fetches.
        sameSite: isProduction ? "none" : "lax",
        secure: isProduction,
    };
}

function setAuthCookie(res, account) {
    const token = jwt.sign(
        { id: account._id.toString(), role: account.role },
        getJwtSecret(),
        { expiresIn: TOKEN_LIFETIME }
    );

    res.cookie(TOKEN_COOKIE, token, {
        ...authCookieOptions(),
        maxAge: 7 * 24 * 60 * 60 * 1000,
    });
}

// Public signup always creates a customer; privileged roles are provisioned separately.
async function register(req, res, next) {
    try {
        const { fullname, email } = req.body;
        const password = req.body.password;
        const phoneNo = req.body.phoneNo;
        const dob = req.body.dob;

        const existingUser = await userModel.findOne({ email });
        const existingOwner = await ownerModel.findOne({ email });
        if (existingUser || existingOwner) {
            return res.status(409).json({ message: "An account with this email already exists." });
        }

        getJwtSecret();

        const account = await userModel.create({
            fullname,
            email,
            password: await bcrypt.hash(password, 12),
            phoneNo: phoneNo?.trim(),
            dob,
        });

        setAuthCookie(res, account);
        return res.status(201).json({ user: publicAccount(account) });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ message: "An account with this email already exists." });
        }
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: error.message });
        }
        return next(error);
    }
}

// Keep customer and staff login endpoints separate while sharing credential checks.
function loginWithModel(accountModel) {
    return async function (req, res, next) {
        try {
            const { email, password } = req.body;

            getJwtSecret();

            const account = await accountModel.findOne({ email }).select("+password");
            if (!account || !(await bcrypt.compare(password, account.password))) {
                return res.status(401).json({ message: "Email or password is incorrect." });
            }

            setAuthCookie(res, account);
            return res.status(200).json({ user: publicAccount(account) });
        } catch (error) {
            return next(error);
        }
    };
}

const loginCustomer = loginWithModel(userModel);
const loginOwner = loginWithModel(ownerModel);

// Clearing the same cookie options ensures browsers remove the authentication token.
function logout(req, res) {
    res.clearCookie(TOKEN_COOKIE, authCookieOptions());
    return res.status(200).json({ message: "Logged out successfully." });
}

function getProfile(req, res) {
    const { _id, fullname, email, role, picture, phoneNo, preferences, addresses, wishlist } = req.user;
    return res.status(200).json({
        user: {
            id: _id,
            fullname,
            email,
            role,
            picture,
            phoneNo,
            preferences,
            addresses,
            wishlist: wishlist || [],
            createdAt: req.user.createdAt,
        },
    });
}

async function updateProfile(req, res, next) {
    try {
        const updates = {};
        for (const key of ["fullname", "phoneNo", "preferences", "addresses", "picture"]) {
            if (req.body[key] !== undefined) updates[key] = req.body[key];
        }
        Object.assign(req.user, updates);
        await req.user.save();
        return getProfile(req, res);
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: error.message });
        }
        return next(error);
    }
}

function isLocalhostUrl(value) {
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(value);
}

function getGoogleConfig() {
    const isProduction = process.env.NODE_ENV === "production";
    const clientId = process.env.GOOGLE_CLIENT_ID || process.env["Client-ID"] || process.env.CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET || process.env["Client-secret"] || process.env.CLIENT_SECRET;
    const redirectUri = (
        process.env.GOOGLE_REDIRECT_URI ||
        (isProduction ? "" : "http://localhost:3000/auth/google/callback")
    ).replace(/\/+$/, "");
    const frontendUrl = (
        process.env.FRONTEND_URL ||
        (isProduction ? "" : "http://localhost:5173")
    ).replace(/\/+$/, "");

    if (!clientId) {
        throw new Error("Google Client ID is not configured.");
    }
    if (!redirectUri) {
        throw new Error("GOOGLE_REDIRECT_URI must be configured for Google sign-in.");
    }
    if (!frontendUrl) {
        throw new Error("FRONTEND_URL must be configured for Google sign-in.");
    }
    if (isProduction && isLocalhostUrl(redirectUri)) {
        throw new Error("GOOGLE_REDIRECT_URI must not point to localhost in production.");
    }
    if (isProduction && isLocalhostUrl(frontendUrl)) {
        throw new Error("FRONTEND_URL must not point to localhost in production.");
    }

    return { clientId, clientSecret, redirectUri, frontendUrl };
}

async function findOrCreateGoogleUser({ googleId, email, fullname, picture }) {
    let user = await userModel.findOne({
        $or: [{ googleId }, { email: email.toLowerCase() }],
    });

    if (user) {
        let changed = false;
        if (!user.googleId && googleId) {
            user.googleId = googleId;
            changed = true;
        }
        if (picture && user.picture !== picture) {
            user.picture = picture;
            changed = true;
        }
        if (fullname && (!user.fullname || user.fullname === user.email.split("@")[0])) {
            user.fullname = fullname;
            changed = true;
        }
        if (changed) {
            await user.save();
        }
        return user;
    }

    user = await userModel.create({
        fullname: fullname || email.split("@")[0],
        email: email.toLowerCase(),
        googleId,
        picture: picture || "",
    });

    return user;
}

function initiateGoogleAuth(req, res) {
    try {
        const { clientId, redirectUri } = getGoogleConfig();
        const rootUrl = "https://accounts.google.com/o/oauth2/v2/auth";
        const timestamp = Date.now();
        const nonce = crypto.randomBytes(32).toString("hex");
        const signature = crypto.createHmac("sha256", getJwtSecret())
            .update(`${timestamp}.${nonce}`)
            .digest("hex");
        const state = `${timestamp}.${nonce}.${signature}`;
        res.cookie("google_oauth_state", state, {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
            maxAge: 10 * 60 * 1000,
        });
        const options = {
            redirect_uri: redirectUri,
            client_id: clientId,
            state,
            access_type: "offline",
            response_type: "code",
            prompt: "consent",
            scope: [
                "https://www.googleapis.com/auth/userinfo.profile",
                "https://www.googleapis.com/auth/userinfo.email",
                "openid",
            ].join(" "),
        };
        const qs = new URLSearchParams(options);
        return res.redirect(`${rootUrl}?${qs.toString()}`);
    } catch (error) {
        console.error("Google OAuth initialization error:", error);
        return res.status(500).json({ message: error.message });
    }
}

async function googleAuthCallback(req, res, next) {
    let frontend = (
        process.env.FRONTEND_URL ||
        (process.env.NODE_ENV === "production" ? "" : "http://localhost:5173")
    ).replace(/\/+$/, "");
    try {
        const { frontendUrl, clientId, clientSecret, redirectUri } = getGoogleConfig();
        frontend = frontendUrl;
        const code = req.query.code;
        const returnedState = typeof req.query.state === "string" ? req.query.state : "";
        const cookieState = typeof req.cookies?.google_oauth_state === "string" ? req.cookies.google_oauth_state : "";
        res.clearCookie("google_oauth_state", {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
        });
        const parts = returnedState.split(".");
        if (
            !cookieState ||
            returnedState !== cookieState ||
            parts.length !== 3 ||
            !/^\d+$/.test(parts[0]) ||
            Date.now() - Number(parts[0]) > 10 * 60 * 1000
        ) {
            return res.redirect(`${frontend}/account?error=${encodeURIComponent("Invalid OAuth state")}`);
        }
        const expectedSignature = crypto.createHmac("sha256", getJwtSecret())
            .update(`${parts[0]}.${parts[1]}`)
            .digest("hex");
        const returnedSignature = Buffer.from(parts[2], "utf8");
        const expectedBuffer = Buffer.from(expectedSignature, "utf8");
        if (
            returnedSignature.length !== expectedBuffer.length ||
            !crypto.timingSafeEqual(returnedSignature, expectedBuffer)
        ) {
            return res.redirect(`${frontend}/account?error=${encodeURIComponent("Invalid OAuth state")}`);
        }

        if (!code) {
            const errorDesc = req.query.error || "Google authorization code missing";
            return res.redirect(`${frontend}/account?error=${encodeURIComponent(errorDesc)}`);
        }

        const tokenResponse = await axios.post(
            "https://oauth2.googleapis.com/token",
            new URLSearchParams({
                code,
                client_id: clientId,
                client_secret: clientSecret,
                redirect_uri: redirectUri,
                grant_type: "authorization_code",
            }).toString(),
            {
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
            }
        );

        const { access_token, id_token: googleIdToken } = tokenResponse.data;

        let googleId = "";
        let email = "";
        let fullname = "";
        let picture = "";

        try {
            const userInfoResponse = await axios.get("https://www.googleapis.com/oauth2/v2/userinfo", {
                headers: { Authorization: `Bearer ${access_token}` },
            });
            googleId = userInfoResponse.data.id;
            email = userInfoResponse.data.email;
            fullname = userInfoResponse.data.name;
            picture = userInfoResponse.data.picture;
        } catch (userInfoError) {
            console.warn("Could not retrieve userinfo endpoint data, will check id_token:", userInfoError.message);
        }

        if ((!email || !picture) && googleIdToken) {
            const decoded = jwt.decode(googleIdToken);
            if (decoded) {
                if (!googleId) googleId = decoded.sub;
                if (!email) email = decoded.email;
                if (!fullname) fullname = decoded.name;
                if (!picture) picture = decoded.picture;
            }
        }

        if (!email) {
            return res.redirect(`${frontend}/account?error=${encodeURIComponent("Could not retrieve email from Google")}`);
        }

        const user = await findOrCreateGoogleUser({ googleId, email, fullname, picture });

        setAuthCookie(res, user);

        return res.redirect(`${frontend}/`);
    } catch (error) {
        console.error("Google OAuth callback error:", error.response?.data || error.message);
        const message = error.response?.data?.error_description || error.message || "Failed to authenticate with Google.";
        if (!frontend) {
            return res.status(500).json({ message });
        }
        return res.redirect(`${frontend}/account?error=${encodeURIComponent(message)}`);
    }
}

async function loginWithGoogleCredential(req, res, next) {
    try {
        const { credential, token } = req.body;
        const idToken = credential || token;

        if (!idToken) {
            return res.status(400).json({ message: "Google credential/token is required." });
        }

        const { clientId } = getGoogleConfig();

        const verificationResponse = await axios.get(`https://oauth2.googleapis.com/tokeninfo?id_token=${idToken}`);
        const payload = verificationResponse.data;

        if (payload.aud !== clientId) {
            return res.status(401).json({ message: "Invalid Google token audience." });
        }

        const { sub: googleId, email, name: fullname, picture } = payload;

        if (!email) {
            return res.status(400).json({ message: "Email not provided by Google." });
        }

        const user = await findOrCreateGoogleUser({ googleId, email, fullname, picture });

        setAuthCookie(res, user);

        return res.status(200).json({ user: publicAccount(user) });
    } catch (error) {
        console.error("Google ID Token verification error:", error.response?.data || error.message);
        return res.status(401).json({
            message: "Unable to verify Google credentials. Please try signing in again.",
        });
    }
}

async function forgotPassword(req, res, next) {
    const genericMessage = "If an account exists for this email, a password reset link will be sent.";
    try {
        const email = String(req.body?.email || "").trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
            return res.status(202).json({ message: genericMessage });
        }

        if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
            const error = new Error("Password reset email is temporarily unavailable. Please try again later.");
            error.status = 503;
            throw error;
        }

        const transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT || 587),
            secure: process.env.SMTP_SECURE === "true",
            auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        });
        const user = await userModel.findOne({ email }).select("+passwordResetTokenHash");
        if (user) {
            const token = crypto.randomBytes(32).toString("hex");
            user.passwordResetTokenHash = crypto.createHash("sha256").update(token).digest("hex");
            user.passwordResetExpires = new Date(Date.now() + 30 * 60 * 1000);
            await user.save();

            try {
                const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
                await transporter.sendMail({
                    from: process.env.SMTP_FROM || process.env.SMTP_USER,
                    to: email,
                    subject: "Reset your FasGifts password",
                    text: `Reset your password within 30 minutes: ${frontendUrl}/reset-password?token=${token}`,
                });
            } catch (error) {
                await userModel.updateOne(
                    { _id: user._id },
                    { $unset: { passwordResetTokenHash: 1, passwordResetExpires: 1 } },
                );
                throw error;
            }
        }
        return res.status(202).json({ message: genericMessage });
    } catch (error) {
        return next(error);
    }
}

async function resetPassword(req, res, next) {
    try {
        const token = String(req.body?.token || "");
        const password = String(req.body?.password || "");
        if (!/^[a-f0-9]{64}$/i.test(token) || password.length < 8) {
            return res.status(400).json({ message: "Reset token or password is invalid." });
        }
        const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
        const user = await userModel.findOne({
            passwordResetTokenHash: tokenHash,
            passwordResetExpires: { $gt: new Date() },
        }).select("+passwordResetTokenHash");
        if (!user) {
            return res.status(400).json({ message: "Reset link is invalid or has expired." });
        }
        user.password = await bcrypt.hash(password, 12);
        user.passwordResetTokenHash = undefined;
        user.passwordResetExpires = undefined;
        await user.save();
        return res.status(200).json({ message: "Password has been reset." });
    } catch (error) {
        return next(error);
    }
}

module.exports = {
    register,
    loginCustomer,
    loginOwner,
    logout,
    getProfile,
    updateProfile,
    publicAccount,
    initiateGoogleAuth,
    googleAuthCallback,
    loginWithGoogleCredential,
    forgotPassword,
    resetPassword,
};
