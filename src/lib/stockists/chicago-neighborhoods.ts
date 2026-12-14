/**
 * Fallback neighborhood for a Chicago shop, by ZIP, for /chicago — used
 * only when the shop's row in the store sheet has no "Neighborhood".
 *
 * ZIPs don't follow neighborhood lines (60640 is both Andersonville and
 * Uptown; 60647 is both Logan Square and Bucktown), so each ZIP gets the
 * one name a Chicagoan would most likely use for it. When that's wrong
 * for a particular shop, fill in its Neighborhood cell in the sheet —
 * that always wins. A ZIP not listed here puts the shop under
 * "Around the City".
 */
export const CHICAGO_ZIP_NEIGHBORHOODS: Record<string, string> = {
  "60601": "The Loop",
  "60602": "The Loop",
  "60603": "The Loop",
  "60604": "The Loop",
  "60605": "South Loop",
  "60606": "The Loop",
  "60607": "West Loop",
  "60608": "Pilsen",
  "60610": "Old Town",
  "60611": "Streeterville",
  "60612": "Near West Side",
  "60613": "Lakeview",
  "60614": "Lincoln Park",
  "60615": "Hyde Park",
  "60616": "Chinatown",
  "60618": "North Center",
  "60622": "Wicker Park",
  "60625": "Lincoln Square",
  "60626": "Rogers Park",
  "60630": "Jefferson Park",
  "60637": "Hyde Park",
  "60640": "Uptown",
  "60641": "Portage Park",
  "60642": "West Town",
  "60643": "Beverly",
  "60645": "West Ridge",
  "60647": "Logan Square",
  "60651": "Humboldt Park",
  "60653": "Bronzeville",
  "60654": "River North",
  "60657": "Lakeview",
  "60659": "West Ridge",
  "60660": "Edgewater",
  "60661": "West Loop",
};

/** Heading for city shops with no Neighborhood and no ZIP match. */
export const UNPLACED_NEIGHBORHOOD = "Around the City";
