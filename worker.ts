import Redis from "ioredis";
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const redis = new Redis(process.env.REDIS_URL as string);
let running = true;

// Ctrl+C or a deploy's stop signal ends the loop cleanly instead of killing it mid-message.
function stop() {
  running = false;
  redis.disconnect();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

/**
 * Takes notifications off the "notifications" list that the API fills (clock-ins, claimed shifts).
 * Today it only logs them: sending a real email or SMS (Nodemailer, Twilio) goes where the comment says.
 */
async function processQueue() {
  console.log("Worker started, waiting for notifications...");

  while (running) {
    try {
      // A message is returned the moment it arrives. The 30 seconds is only how long an empty wait lasts before
      // asking again: longer means fewer Redis commands while idle. Stopping is not delayed, stop() disconnects.
      const result = await redis.brpop("notifications", 30);
      if (!result) continue;

      const [, message] = result;
      const notification = JSON.parse(message);
      console.log("Processing notification:", notification);
      // Real app: send the email or SMS here.
    } catch (err) {
      if (!running) break;
      // One bad message or a brief Redis hiccup must not end the worker. Log it and keep going.
      console.error("Worker error (continuing):", err);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  console.log("Worker stopped.");
}

processQueue();
