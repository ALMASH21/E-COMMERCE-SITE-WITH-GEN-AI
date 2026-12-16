const { authUser } = require("./isLoggedIn");

module.exports = function optionalAuth(req, res, next) {
    const authorization = req.get("authorization");
    const hasBearerToken = authorization && authorization.startsWith("Bearer ");
    if (!req.cookies?.token && !hasBearerToken) {
        return next();
    }

    return authUser(req, res, next);
};
