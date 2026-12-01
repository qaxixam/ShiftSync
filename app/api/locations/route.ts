import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { fail, getAuth, readBody, route } from "@/lib/api-helpers";
import { AddLocationBody } from "@/lib/validation";
import Location from "@/models/Location";

// List the caller's company locations (all roles).
export const GET = route("list locations", async (req: Request) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");

  await connectDB();
  const locations = await Location.find({ companyId: auth.companyId }).sort({ name: 1 });
  return NextResponse.json({ locations });
});

// Add a location (admin only). Clock-in distance is measured against these coordinates.
export const POST = route("add location", async (req: Request) => {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");
  if (auth.role !== "admin") return fail(403, "Only admin can add locations");

  const body = await readBody(req, AddLocationBody);
  if (!body.ok) return body.res;
  const { name, latitude, longitude, radiusMeters } = body.data;

  await connectDB();
  const location = await Location.create({
    name,
    companyId: auth.companyId,
    latitude,
    longitude,
    radiusMeters: radiusMeters ?? 100,
  });
  return NextResponse.json({ message: "Location created", location });
});
