import { describe, expect, it } from "vitest";
import { distanceMeters } from "@/lib/geo";

describe("distanceMeters", () => {
  const here = { latitude: 51.5007, longitude: -0.1246 };

  it("is zero for the same point", () => {
    expect(distanceMeters(here, here)).toBe(0);
  });

  it("measures one degree of latitude as about 111 km", () => {
    const d = distanceMeters({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 });
    expect(d).toBeGreaterThan(111_000);
    expect(d).toBeLessThan(111_400);
  });

  it("is the same in both directions", () => {
    const there = { latitude: 51.5017, longitude: -0.1256 };
    expect(distanceMeters(here, there)).toBeCloseTo(distanceMeters(there, here), 6);
  });

  it("tells 50 m from 500 m, which is what the geofence needs", () => {
    // 0.00045 degrees of latitude is about 50 m
    const near = distanceMeters(here, { latitude: here.latitude + 0.00045, longitude: here.longitude });
    const far = distanceMeters(here, { latitude: here.latitude + 0.0045, longitude: here.longitude });
    expect(near).toBeGreaterThan(45);
    expect(near).toBeLessThan(55);
    expect(far).toBeGreaterThan(480);
    expect(far).toBeLessThan(520);
  });

  it("handles points on opposite sides of the date line", () => {
    const d = distanceMeters({ latitude: 0, longitude: 179.9999 }, { latitude: 0, longitude: -179.9999 });
    expect(d).toBeLessThan(30);
  });
});
