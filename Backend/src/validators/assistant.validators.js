const { body } = require("express-validator");

module.exports = [
    body("productId").optional({ nullable: true, checkFalsy: true }).isMongoId().withMessage("Invalid product ID."),
    body("comparisonProductId").optional({ nullable: true, checkFalsy: true }).isMongoId().withMessage("Invalid comparison product ID."),
    body("compareSelected").optional().isBoolean().toBoolean().withMessage("compareSelected must be a boolean."),
    body("message").isString().trim().notEmpty().isLength({ max: 2000 }).withMessage("Message must be at most 2,000 characters."),
    body("history").optional().isArray({ max: 10 }).withMessage("Conversation history may contain at most 10 messages."),
    body("history.*.role").optional().isIn(["user", "assistant"]).withMessage("Conversation role is invalid."),
    body("history.*.text").optional().isString().trim().notEmpty().isLength({ max: 2000 }).withMessage("Conversation message must be at most 2,000 characters."),
];
