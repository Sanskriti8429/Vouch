import { seededRandom } from '../engine/simulate';
import { CAUSED_LABEL, SAMPLE_LABEL } from './history';

export interface SampleTicket {
  summary: string;
  labels: string[];
  priority: 'High' | 'Medium' | 'Low';
}

/** Made-up work and what went wrong with it: [title, description, incident title, a second area it also touches]. */
type Work = [string, string, string, string?];

/** Failure rates differ by area on purpose, so the demo has a pattern to find. */
const AREAS: { name: string; rate: number; work: Work[] }[] = [
  {
    name: 'docs',
    rate: 0.02,
    work: [
      ['Rewrite the installation help article', 'Refresh screenshots and steps.', 'Help article linked to a removed installer'],
      ['Add examples to the export guide', 'Show a CSV export example.', 'Export guide example deleted customer files'],
      ['Correct typos in the onboarding checklist', 'Spelling and formatting only.', 'Onboarding checklist sent the wrong link'],
    ],
  },
  {
    name: 'ui',
    rate: 0.08,
    work: [
      ['Move the save button on the settings screen', 'Settings layout tidy up.', 'Settings could not be saved on small screens'],
      ['Add dark mode colours to the dashboard', 'Theme tokens for the dashboard.', 'Dashboard text became unreadable in dark mode'],
      ['Redesign the profile photo upload dialog', 'New upload dialog with cropping.', 'Profile photo upload froze the browser'],
    ],
  },
  {
    name: 'search',
    rate: 0.1,
    work: [
      ['Boost recent documents in search ranking', 'Adjust ranking weights by date.', 'Search ranking hid older contracts'],
      ['Add typo tolerance to search queries', 'Fuzzy matching for short queries.', 'Fuzzy search queries timed out'],
      ['Rebuild the search index nightly', 'Schedule a full index rebuild.', 'Search returned nothing during the index rebuild'],
    ],
  },
  {
    name: 'api',
    rate: 0.35,
    work: [
      ['Rename fields in the orders API response', 'Use camel case in the response JSON.', 'Mobile app crashed on renamed orders API fields', 'billing'],
      ['Add pagination to the customers API', 'Return customers in pages of fifty.', 'Partner sync lost customers after API pagination', 'search'],
      ['Change the date format in API responses', 'Switch timestamps to ISO format.', 'Reports broke on the new API date format'],
    ],
  },
  {
    name: 'billing',
    rate: 0.3,
    work: [
      ['Change tax rounding on invoices', 'Round tax per line instead of per invoice.', 'Invoices showed wrong tax totals after rounding change'],
      ['Apply discount codes at checkout', 'Discount before tax at checkout.', 'Checkout charged customers twice with discount codes'],
      ['Add a new currency to payment settings', 'Support payments in yen.', 'Yen payments were charged one hundred times too high'],
    ],
  },
  {
    name: 'login',
    rate: 0.4,
    work: [
      ['Shorten the session timeout', 'Expire idle login sessions sooner.', 'Users were logged out during checkout sessions', 'billing'],
      ['Add password reset rate limiting', 'Limit reset emails per account.', 'Password reset emails stopped for everyone'],
      ['Move login tokens to secure cookies', 'Store the session token in a cookie.', 'Login loop after moving tokens to cookies'],
    ],
  },
];

export interface SampleTicket {
  summary: string;
  description: string;
  labels: string[];
  priority: 'High' | 'Medium' | 'Low';
}

/** The same seed always gives the same history, oldest first. */
export function sampleHistory(count = 40, seed = 7): SampleTicket[] {
  const random = seededRandom(seed);
  const tickets: SampleTicket[] = [];
  for (let n = 1; n <= count; n++) {
    const area = AREAS[Math.floor(random() * AREAS.length)];
    const failed = random() < area.rate;
    const urgent = random();
    const [title, description, incident, also] = area.work[n % area.work.length];
    tickets.push({
      summary: `[Sample] ${title}`,
      description,
      labels: [area.name, ...(also ? [also] : []), SAMPLE_LABEL, ...(failed ? [CAUSED_LABEL] : [])],
      // Priority follows risk only loosely, as it often does.
      priority: urgent < 0.15 + area.rate / 2 ? 'High' : urgent < 0.7 ? 'Medium' : 'Low',
    });
    if (failed) {
      tickets.push({
        summary: `[Sample] ${incident}`,
        description: `Happened after: ${title}.`,
        labels: [area.name, ...(also ? [also] : []), SAMPLE_LABEL, 'incident'],
        priority: 'High',
      });
    }
  }
  return tickets;
}
