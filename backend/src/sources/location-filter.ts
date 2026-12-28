/**
 * Location rule for sources that list jobs from everywhere (remote boards,
 * company boards, HN): keep a job only if it can be done from India.
 * Eligibility labels are still worked out later; this only drops jobs that
 * clearly name other places (e.g. "US Only", "Europe", "Berlin").
 */
export interface LocationCheck {
  keep: boolean;
  reason: string;
}

const INDIA = /\b(india|indian|bharat|bengaluru|bangalore|mumbai|pune|hyderabad|chennai|new delhi|delhi|ncr|gurugram|gurgaon|noida|ahmedabad|gandhinagar|gujarat|kolkata|kochi|cochin|jaipur|chandigarh|indore|coimbatore|vadodara|surat|trivandrum|thiruvananthapuram|karnataka|maharashtra|telangana|tamil nadu|kerala)\b/i;
const WORLDWIDE = /\b(worldwide|world ?wide|anywhere|global(ly)?|all locations|any location|international|remote ?- ?global)\b/i;
const ASIA = /\b(apac|asia|asia[- ]pacific|south asia|ist|indian standard time|gmt ?\+ ?5:?30|utc ?\+ ?5:?30)\b/i;
const UAE = /\b(dubai|abu dhabi|sharjah|united arab emirates|uae)\b/i;
/** Words that say how, not where: stripped before deciding whether a place is named. */
const NOT_A_PLACE = /\b(remote|fully|100%|hybrid|on-?site|onsite|in-?office|office|work from home|wfh|distributed|first|friendly|only|based|location|locations|flexible|or|and|the|in|timezones?|time zones?)\b/gi;

export function checkOpenToIndia(location: string | null | undefined, restrictions: string[] = [], isRemote = false): LocationCheck {
  const text = [location ?? '', ...restrictions].join(' ; ').trim();
  if (INDIA.test(text)) return { keep: true, reason: 'India' };
  if (WORLDWIDE.test(text)) return { keep: true, reason: 'worldwide' };
  if (ASIA.test(text)) return { keep: true, reason: 'Asia/APAC' };
  if (UAE.test(text)) return { keep: true, reason: 'UAE (UAE rules decide eligibility)' };

  const place = text.replace(NOT_A_PLACE, ' ').replace(/[^\p{L}]+/gu, ' ').trim();
  if (!place) {
    return isRemote || /remote|anywhere|distributed/i.test(text)
      ? { keep: true, reason: 'remote, no country named' }
      : { keep: false, reason: 'no location given and not remote' };
  }
  return { keep: false, reason: `restricted to ${text.slice(0, 80)}` };
}

export function isOpenToIndia(location: string | null | undefined, restrictions: string[] = [], isRemote = false): boolean {
  return checkOpenToIndia(location, restrictions, isRemote).keep;
}
