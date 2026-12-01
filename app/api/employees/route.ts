import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/mongodb";
import { fail, getAuth, readBody, route } from "@/lib/api-helpers";
import { AddEmployeeBody } from "@/lib/validation";
import User from "@/models/User";

// List the people in the caller's company (admin or manager). Passwords are never returned.
export const GET = route("list employees", async (req: Request) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");
  if (auth.role !== "admin" && auth.role !== "manager") {
    return fail(403, "Only admin or manager can list employees");
  }

  await connectDB();
  const employees = await User.find({ companyId: auth.companyId })
    .select("name email role createdAt")
    .sort({ name: 1 });
  return NextResponse.json({ employees });
});

// Add a manager or employee to the caller's company (admin only).
export const POST = route("add employee", async (req: Request) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");
  if (auth.role !== "admin") return fail(403, "Only admin can add employees");

  const body = await readBody(req, AddEmployeeBody);
  if (!body.ok) return body.res;
  const { name, email, password, newRole } = body.data;

  await connectDB();
  const taken = await User.exists({ email }).collation({ locale: "en", strength: 2 });
  if (taken) return fail(409, "An account with this email already exists");

  try {
    const user = await User.create({
      name,
      email,
      password: await bcrypt.hash(password, 10),
      role: newRole,
      companyId: auth.companyId,
    });
    return NextResponse.json({
      message: "Employee added",
      user: { _id: user._id.toString(), name: user.name, email: user.email, role: user.role },
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return fail(409, "An account with this email already exists");
    throw err;
  }
});
