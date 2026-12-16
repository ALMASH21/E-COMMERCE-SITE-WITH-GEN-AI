const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });

const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const connectDatabase = require("../config/database");
const ownerModel = require("../models/owner-model");

// Development-only helper: creates an owner account or promotes an existing
// staff account to the exact "owner" role required by AI Analytics.
function readArgument(name) {
    const prefix = `--${name}=`;
    const match = process.argv.find((argument) => argument.startsWith(prefix));
    if (match) return match.slice(prefix.length);
    const envName = `OWNER_${name.toUpperCase().replace(/-/g, "_")}`;
    return process.env[envName];
}

async function main() {
    const email = String(readArgument("email") || "").trim().toLowerCase();
    const password = String(readArgument("password") || "");
    const fullname = String(readArgument("name") || readArgument("fullname") || "Store Owner").trim();

    if (!email || !password) {
        console.error("Usage: npm run create-owner -- --email=owner@example.com --password=your-password --name=\"Store Owner\"");
        process.exitCode = 1;
        return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        console.error("Please provide a valid email address.");
        process.exitCode = 1;
        return;
    }
    if (password.length < 8) {
        console.error("Password must contain at least 8 characters.");
        process.exitCode = 1;
        return;
    }

    await connectDatabase();
    const existing = await ownerModel.findOne({ email });
    if (existing) {
        existing.fullname = fullname || existing.fullname;
        existing.password = await bcrypt.hash(password, 12);
        existing.role = "owner";
        await existing.save();
        console.log(`Updated existing staff account ${email} to role "owner".`);
    } else {
        await ownerModel.create({
            fullname,
            email,
            password: await bcrypt.hash(password, 12),
            role: "owner",
        });
        console.log(`Created owner account ${email}.`);
    }

    await mongoose.disconnect();
}

main().catch(async (error) => {
    console.error("Unable to create the owner account:", error.message);
    try {
        await mongoose.disconnect();
    } catch {
        // Ignore disconnect errors while reporting the original failure.
    }
    process.exitCode = 1;
});
