// Nairobi's day and hour. The functions run on GMT and Kenya is three hours
// ahead all year, so between midnight and 3am here the server is still on
// yesterday. Notifications are about "today", "this weekend" and "the hour
// people tap", all of which mean Nairobi's. Stored times stay in GMT, like
// everywhere else; these turn one into Nairobi's clock to be read or counted.

const AHEAD = 3 * 3600000;

/** A moment as an ISO string on Nairobi's clock. Read its day and hour; never store it. */
export const localIso = (at = Date.now()) => new Date(new Date(at).getTime() + AHEAD).toISOString();

/** The day in Nairobi, `offset` days from today. */
export const localDay = (offset = 0) => localIso(Date.now() + offset * 86400000).slice(0, 10);

/** The day in Nairobi on which something stored in GMT happened; '' for nothing. */
export const dayOf = (iso) => (iso ? localIso(iso).slice(0, 10) : '');
