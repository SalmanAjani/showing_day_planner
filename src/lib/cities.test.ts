import { describe, expect, it } from "vitest";
import { CITIES, DEFAULT_CITY_ID, findCityById, getCityById } from "./cities";

describe("GTA city configuration", () => {
  it("defines the six required GTA cities with America/Toronto timezone and valid coordinates", () => {
    const ids = CITIES.map((c) => c.id);
    expect(ids).toEqual([
      "brampton",
      "mississauga",
      "toronto",
      "vaughan",
      "oakville",
      "milton",
    ]);

    for (const city of CITIES) {
      expect(city.timezone).toBe("America/Toronto");
      expect(city.latitude).toBeGreaterThan(43);
      expect(city.latitude).toBeLessThan(44.5);
      expect(city.longitude).toBeGreaterThan(-80.5);
      expect(city.longitude).toBeLessThan(-79);
      expect(findCityById(city.id)).toEqual(city);
      expect(getCityById(city.id)).toEqual(city);
    }
  });

  it("returns undefined for unsupported city IDs in findCityById and falls back in getCityById", () => {
    expect(findCityById("ottawa")).toBeUndefined();
    expect(getCityById(DEFAULT_CITY_ID).id).toBe(DEFAULT_CITY_ID);
  });
});
