const { body } = require("express-validator");

module.exports = [
    body("question")
        .isString().withMessage("Question must be text.")
        .bail()
        .trim()
        .notEmpty().withMessage("Question is required.")
        .bail()
        .isLength({ max: 500 }).withMessage("Question must be at most 500 characters."),
];
