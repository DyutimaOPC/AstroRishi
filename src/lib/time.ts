/** The moment `hours` ago, as an ISO string, for "since" queries. */
export const hoursAgoIso = (hours: number): string => new Date(Date.now() - hours * 3_600_000).toISOString();
