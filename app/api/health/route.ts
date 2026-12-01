import { connection, NextResponse } from "next/server";
import mongoose from "mongoose";
import redis from "@/lib/redis";
import { connectDB } from "@/lib/mongodb";

/**
 * For uptime monitors and deploy checks. Public, and reveals nothing but "ok" or "down".
 * `connection()` keeps it out of the build-time prerender, so it checks the live services on every call.
 */
export async function GET() {
  await connection();
  try {
    await connectDB();
    await mongoose.connection.db?.admin().ping();
    await redis.ping();
    return NextResponse.json({ status: "ok" });
  } catch (err) {
    console.error("[health] check failed:", err);
    return NextResponse.json({ status: "down" }, { status: 503 });
  }
}
