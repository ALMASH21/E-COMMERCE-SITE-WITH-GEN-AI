const mongoose = require("mongoose");

const userMemorySchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
        required: true,
        unique: true,
    },
    budgetMax: { type: Number, min: 0, max: 1000000 },
    preferredCategories: [{ type: String, trim: true, maxlength: 60 }],
    intendedUses: [{ type: String, trim: true, maxlength: 120 }],
    requiredFeatures: [{ type: String, trim: true, maxlength: 120 }],
    avoidedFeatures: [{ type: String, trim: true, maxlength: 120 }],
}, { timestamps: true });

module.exports = mongoose.model("userShoppingMemory", userMemorySchema);
