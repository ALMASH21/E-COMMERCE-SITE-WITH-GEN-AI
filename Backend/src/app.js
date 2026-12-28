const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const express = require("express");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");

const ownersRouter = require("./routes/ownersRouter");
const productsRouter = require("./routes/productsRouter");
const usersRouter = require("./routes/usersRouter");
const ordersRouter = require("./routes/ordersRouter");
const paymentsRouter = require("./routes/paymentsRouter");
const activityRouter = require("./routes/activityRouter");
const assistantRouter = require("./routes/assistantRouter");
const analyticsRouter = require("./routes/analyticsRouter");
const authController = require("./controllers/auth.controller");

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet());

const configuredOrigins = [
    process.env.FRONTEND_URL,
    ...(process.env.CORS_ORIGINS || "").split(",").map((origin) => origin.trim()),
].filter(Boolean).map((origin) => origin.replace(/\/$/, ""));

// Exact-origin CORS with credentials. Do not reflect an arbitrary Origin.
app.use((req, res, next) => {
    const origin = req.get("origin");
    const allowedOrigin = origin && configuredOrigins.includes(origin);
    if (origin && allowedOrigin) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    }
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && origin && !allowedOrigin) {
        return res.status(403).json({ message: "Origin is not allowed." });
    }
    if (req.method === "OPTIONS") {
        return res.sendStatus(204);
    }
    next();
});

app.use(express.json({ limit: "4mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "..", "Public")));
app.use(cookieParser());

// Top-level Google OAuth routes matching Google Cloud Console redirect URI
// e.g. http://localhost:3000/auth/google/callback
app.get("/auth/google", authController.initiateGoogleAuth);
app.get("/auth/google/callback", authController.googleAuthCallback);
app.post("/auth/google", authController.loginWithGoogleCredential);

app.use("/owners", ownersRouter);
app.use("/users", usersRouter);
app.use("/products", productsRouter);
app.use("/orders", ordersRouter);
app.use("/payments", paymentsRouter);
app.use("/activity", activityRouter);
app.use("/assistant", assistantRouter);
app.use("/analytics", analyticsRouter);

// Centralize unexpected route errors without exposing internal details.
app.use((error, req, res, next) => {
    console.error(error);
    if (res.headersSent) {
        return next(error);
    }
    return res.status(error.status || 500).json({
        message: error.status ? error.message : "Internal server error.",
    });
});

module.exports = app;
