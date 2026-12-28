import { checkOpenToIndia } from './location-filter.js';

// Location strings below are real ones from Remote OK, Remotive, Jobicy, WWR,
// Lever and SmartRecruiters responses saved on 24 Dec 2026.
describe('checkOpenToIndia', () => {
  it.each([
    ['Bengaluru', 'India'],
    ['Bengaluru, , India', 'India'],
    ['Remote - India', 'India'],
    ['Pune, Maharashtra, India', 'India'],
    ['Worldwide', 'worldwide'],
    ['Anywhere in the World', 'worldwide'],
    ['All Locations', 'worldwide'],
    ['APAC', 'Asia/APAC'],
    ['Asia', 'Asia/APAC'],
    ['USA, Canada, South Africa, Morocco, Europe, APAC, Latin America (LATAM)', 'Asia/APAC'],
    ['Dubai, United Arab Emirates', 'UAE (UAE rules decide eligibility)'],
  ])('keeps %s', (location, reason) => {
    expect(checkOpenToIndia(location, [], true)).toEqual({ keep: true, reason });
  });

  it('keeps a remote job that names no place', () => {
    expect(checkOpenToIndia('', [], true)).toEqual({ keep: true, reason: 'remote, no country named' });
    expect(checkOpenToIndia('Remote', [], false).keep).toBe(true);
    expect(checkOpenToIndia('100% Remote', [], false).keep).toBe(true);
  });

  it.each(['US Only', 'UK Only', 'Europe', 'EMEA', 'Canada Only', 'USA', 'LATAM', 'Remote - US', 'Berlin, Germany', 'Oceania', 'Americas, LATAM, Canada, USA timezones'])('drops %s', (location) => {
    expect(checkOpenToIndia(location, [], true).keep).toBe(false);
  });

  it('drops a job with no location that is not remote', () => {
    expect(checkOpenToIndia(null, [], false)).toEqual({ keep: false, reason: 'no location given and not remote' });
  });

  it('reads extra locations (restrictions, other offices)', () => {
    expect(checkOpenToIndia('San Francisco', ['India'], true).keep).toBe(true);
    expect(checkOpenToIndia(null, ['Germany', 'France'], true).keep).toBe(false);
  });
});
