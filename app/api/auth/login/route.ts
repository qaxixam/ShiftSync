import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/mongodb";
import { checkRateLimit } from "@/lib/rateLimiter";
import { sessionCookie, signToken } from "@/lib/auth";
import { clientIp, fail, readBody, route } from "@/lib/api-helpers";
import { LoginBody } from "@/lib/validation";
import User from "@/models/User";

// Compared against when the email is unknown, so a missing account takes as long to reject as a wrong password.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

export const POST = route("login", async (req: Request) => {
  const body = await readBody(req, LoginBody);
  if (!body.ok) return body.res;
  const { email, password } = body.data;

  // 10 tries a minute per address and email slows password guessing without locking real users out.
  const allowed = await checkRateLimit(`rate-limit:login:${clientIp(req)}:${email}`, 10, 60);
  if (!allowed) return fail(429, "Too many sign-in attempts. Wait a minute and try again.");

  await connectDB();
  // Case-insensitive match, so accounts created with a capital letter still sign in.
  const user = await User.findOne({ email }).collation({ locale: "en", strength: 2 });
  const ok = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
  if (!user || !ok) return fail(401, "Invalid email or password");

  const token = await signToken({ userId: user._id.toString(), role: user.role, companyId: user.companyId.toString() });
  const res = NextResponse.json({
    message: "Login successful",
    token, // kept for scripts and API clients; the browser uses the HttpOnly cookie below
    user: { _id: user._id.toString(), name: user.name, email: user.email, role: user.role },
  });
  res.cookies.set(sessionCookie(token));
  return res;
});
