import mongoose from "mongoose";

declare global {
  var __mongoConnection: Promise<typeof mongoose> | undefined;
}

/**
 * Connects once and reuses the connection. The promise is kept on `global` so that concurrent requests
 * (and Next's dev reloads) share one connection instead of each opening their own.
 */
export async function connectDB(): Promise<void> {
  if (mongoose.connection.readyState === 1) return;
  global.__mongoConnection ??= mongoose
    .connect(process.env.MONGODB_URI as string, { serverSelectionTimeoutMS: 8000, maxPoolSize: 10 })
    .catch((error) => {
      global.__mongoConnection = undefined; // let the next request try again
      console.error("Error connecting to MongoDB:", error);
      throw error;
    });
  await global.__mongoConnection;
}
