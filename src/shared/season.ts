export interface SeasonWindow {
  id: number;
  startsOn: string | null;
  endsOn: string | null;
  isActive: boolean;
}

const includesDate = (season: SeasonWindow, dueOn: string): boolean => {
  if (season.startsOn === null && season.endsOn === null) {
    return false;
  }

  if (season.startsOn !== null && dueOn < season.startsOn) {
    return false;
  }

  if (season.endsOn !== null && dueOn > season.endsOn) {
    return false;
  }

  return true;
};

/**
 * Picks the default season for a new order (DESIGN.md 7.2):
 * the season whose dates include `dueOn` (preferring the active season on overlap),
 * else the active season, else null.
 */
export const pickDefaultSeason = <T extends SeasonWindow>(
  seasons: readonly T[],
  dueOn: string
): T | null => {
  const matches = seasons.filter((season) => includesDate(season, dueOn));

  if (matches.length > 0) {
    const activeMatch = matches.find((season) => season.isActive);

    return activeMatch ?? matches[0] ?? null;
  }

  return seasons.find((season) => season.isActive) ?? null;
};
