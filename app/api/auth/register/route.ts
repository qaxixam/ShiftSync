import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/mongodb";
import { checkRateLimit } from "@/lib/rateLimiter";
import { sessionCookie, signToken } from "@/lib/auth";
import { clientIp, fail, readBody, route } from "@/lib/api-helpers";
import { RegisterBody } from "@/lib/validation";
import Company from "@/models/Company";
import User from "@/models/User";

export const POST = route("register", async (req: Request) => {
  const body = await readBody(req, RegisterBody);
  if (!body.ok) return body.res;
  const { name, email, password, companyName } = body.data;

  // Each sign-up creates a company, so cap them per address.
  const allowed = await checkRateLimit(`rate-limit:register:${clientIp(req)}`, 5, 3600);
  if (!allowed) return fail(429, "Too many sign-ups from this address. Try again later.");

  await connectDB();
  const taken = await User.exists({ email }).collation({ locale: "en", strength: 2 });
  if (taken) return fail(409, "An account with this email already exists");

  const hashedPassword = await bcrypt.hash(password, 10);
  const company = await Company.create({ name: companyName });
  let user;
  try {
    user = await User.create({ name, email, password: hashedPassword, role: "admin", companyId: company._id });
  } catch (err) {
    await Company.deleteOne({ _id: company._id }); // do not leave an empty company behind
    if ((err as { code?: number }).code === 11000) return fail(409, "An account with this email already exists");
    throw err;
  }
  company.createdBy = user._id;
  await company.save();

  const token = await signToken({ userId: user._id.toString(), role: user.role, companyId: company._id.toString() });
  const res = NextResponse.json({
    message: "Registered successfully",
    token,
    user: { _id: user._id.toString(), name: user.name, email: user.email, role: user.role },
  });
  res.cookies.set(sessionCookie(token));
  return res;
});
