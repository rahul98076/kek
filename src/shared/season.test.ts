import { describe, expect, it } from "bun:test";

import { pickDefaultSeason } from "./season";
import type { SeasonWindow } from "./season";

const CHRISTMAS: SeasonWindow = {
  id: 1,
  startsOn: "2026-12-01",
  endsOn: "2026-12-31",
  isActive: true,
};

const EASTER: SeasonWindow = {
  id: 2,
  startsOn: "2027-03-15",
  endsOn: "2027-04-05",
  isActive: false,
};

const YEAR_ROUND: SeasonWindow = {
  id: 3,
  startsOn: null,
  endsOn: null,
  isActive: false,
};

describe("pickDefaultSeason", () => {
  it("picks the season whose date range includes the due date", () => {
    const seasons = [CHRISTMAS, EASTER];

    expect(pickDefaultSeason(seasons, "2026-12-01")?.id).toBe(1);
    expect(pickDefaultSeason(seasons, "2026-12-24")?.id).toBe(1);
    expect(pickDefaultSeason(seasons, "2026-12-31")?.id).toBe(1);
    expect(pickDefaultSeason(seasons, "2027-03-20")?.id).toBe(2);
  });

  it("falls back to the active season when no season dates include the due date", () => {
    const seasons = [CHRISTMAS, EASTER, YEAR_ROUND];

    expect(pickDefaultSeason(seasons, "2027-01-05")?.id).toBe(1);
    expect(pickDefaultSeason(seasons, "2026-11-15")?.id).toBe(1);
  });

  it("prefers the active season when multiple season ranges overlap", () => {
    const overlap: SeasonWindow = {
      id: 4,
      startsOn: "2026-12-20",
      endsOn: "2027-01-10",
      isActive: false,
    };

    expect(pickDefaultSeason([overlap, CHRISTMAS], "2026-12-25")?.id).toBe(1);
  });

  it("supports open-ended start or end dates", () => {
    const openEnd: SeasonWindow = {
      id: 5,
      startsOn: "2027-05-01",
      endsOn: null,
      isActive: false,
    };

    const openStart: SeasonWindow = {
      id: 6,
      startsOn: null,
      endsOn: "2026-06-30",
      isActive: false,
    };

    expect(pickDefaultSeason([CHRISTMAS, openEnd], "2027-06-01")?.id).toBe(5);
    expect(pickDefaultSeason([CHRISTMAS, openStart], "2026-05-01")?.id).toBe(6);
  });

  it("returns null when no season matches and none is active", () => {
    expect(pickDefaultSeason([], "2026-12-20")).toBeNull();
    expect(pickDefaultSeason([EASTER, YEAR_ROUND], "2026-12-20")).toBeNull();
  });
});
