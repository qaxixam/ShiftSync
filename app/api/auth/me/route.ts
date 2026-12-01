import { NextResponse } from "next/server";
import { clearedSessionCookie } from "@/lib/auth";
import { fail, getAuth, route } from "@/lib/api-helpers";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";

/**
 * Who is signed in, read from the database rather than the token, so a changed role or a removed
 * account shows up straight away. The browser calls this on load instead of keeping the token itself.
 */
export const GET = route("me", async (req: Request) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");

  await connectDB();
  const user = await User.findOne({ _id: auth.userId, companyId: auth.companyId }).select("name email role");
  if (!user) {
    const res = fail(401, "This account no longer exists");
    res.cookies.set(clearedSessionCookie());
    return res;
  }
  return NextResponse.json({ user: { _id: user._id.toString(), name: user.name, email: user.email, role: user.role } });
});
