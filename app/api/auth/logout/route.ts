import { NextResponse } from "next/server";
import { clearedSessionCookie } from "@/lib/auth";

/** Signs out by clearing the session cookie. Safe to call when already signed out. */
export async function POST() {
  const res = NextResponse.json({ message: "Signed out" });
  res.cookies.set(clearedSessionCookie());
  return res;
}
