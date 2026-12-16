const express = require("express");
const { authUser, authorizeRoles } = require("../middlewares/isLoggedIn");
const analyticsRateLimit = require("../middlewares/analyticsRateLimit");
const validateRequest = require("../middlewares/validateRequest");
const analyticsValidators = require("../validators/analytics.validators");
const analyticsController = require("../controllers/analytics.controller");

const router = express.Router();

// Hard gate: authentication first, then the exact owner role. Every analytics
// endpoint below inherits this before any AI or database work can happen.
router.use(authUser, authorizeRoles("owner"));

router.get("/status", analyticsController.getStatus);
router.get("/suggestions", analyticsController.getSuggestions);
router.post(
    "/ask",
    analyticsRateLimit,
    analyticsValidators,
    validateRequest,
    analyticsController.ask,
);

module.exports = router;
