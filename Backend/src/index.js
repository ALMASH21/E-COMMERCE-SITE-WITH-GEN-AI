const app = require("./app");
const connectDatabase = require("./config/database");
const modelWarmup = require("./services/analytics/modelWarmup.service");

const port = process.env.PORT || 3000;

connectDatabase()
    .then(() => {
        app.listen(port, () => {
            console.log(`FasGifts backend listening on port ${port}.`);

            // Warm the local analytics model without delaying startup. If Ollama
            // is down the service retries in the background and the rest of the
            // application keeps working normally.
            if (process.env.OLLAMA_WARMUP_DISABLED !== "true") {
                modelWarmup.startWarmup().catch((error) => {
                    console.warn(`[analytics] Warm-up could not start: ${error.message}`);
                });
            }
        });
    })
    .catch((error) => {
        console.error("Unable to start FasGifts backend:", error.message);
        process.exitCode = 1;
    });
