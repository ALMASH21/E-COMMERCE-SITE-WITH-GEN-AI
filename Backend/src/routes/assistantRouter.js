const express = require("express");
const optionalAuth = require("../middlewares/optionalAuth");
const assistantRateLimit = require("../middlewares/assistantRateLimit");
const validateRequest = require("../middlewares/validateRequest");
const assistantValidators = require("../validators/assistant.validators");
const { chat } = require("../services/shoppingAdvisor.service");

const router = express.Router();

router.post(
    "/chat",
    optionalAuth,
    assistantRateLimit,
    assistantValidators,
    validateRequest,
    async (req, res, next) => {
        try {
            const history = req.body.history || [];
            const allowedFields = ["productId", "comparisonProductId", "compareSelected", "message", "history"];
            if (Object.keys(req.body).some((field) => !allowedFields.includes(field))) {
                return res.status(400).json({ message: "Request contains unsupported fields." });
            }
            if (history.some((entry) => (
                !entry
                || Object.keys(entry).some((field) => !["role", "text"].includes(field))
                || !["user", "assistant"].includes(entry.role)
                || typeof entry.text !== "string"
                || !entry.text.trim()
            ))) {
                return res.status(400).json({ message: "Conversation history contains an invalid message." });
            }
            const result = await chat({
                productId: req.body.productId,
                comparisonProductId: req.body.comparisonProductId || null,
                compareSelected: req.body.compareSelected === true,
                message: req.body.message,
                history,
                user: req.user || null,
            });
            return res.status(200).json(result);
        } catch (error) {
            return next(error);
        }
    }
);

module.exports = router;
