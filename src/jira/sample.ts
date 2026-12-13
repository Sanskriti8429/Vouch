import { seededRandom } from '../engine/simulate';
import { CAUSED_LABEL, SAMPLE_LABEL } from './history';

export interface SampleTicket {
  summary: string;
  labels: string[];
  priority: 'High' | 'Medium' | 'Low';
}

/** Made-up failure rates. They differ by area on purpose, so the demo has a pattern to find. */
const AREAS = [
  { name: 'docs', rate: 0.02, work: 'Update the help article' },
  { name: 'ui', rate: 0.08, work: 'Adjust the settings screen' },
  { name: 'search', rate: 0.1, work: 'Tune search ranking' },
  { name: 'api', rate: 0.35, work: 'Change an API response' },
  { name: 'billing', rate: 0.3, work: 'Edit invoice rounding' },
  { name: 'login', rate: 0.4, work: 'Change session handling' },
];

/** The same seed always gives the same history, oldest first. */
export function sampleHistory(count = 40, seed = 7): SampleTicket[] {
  const random = seededRandom(seed);
  const tickets: SampleTicket[] = [];
  for (let n = 1; n <= count; n++) {
    const area = AREAS[Math.floor(random() * AREAS.length)];
    const failed = random() < area.rate;
    const urgent = random();
    tickets.push({
      summary: `[Sample] ${area.work} #${n}`,
      labels: [area.name, SAMPLE_LABEL, ...(failed ? [CAUSED_LABEL] : [])],
      // Priority follows risk only loosely, as it often does.
      priority: urgent < 0.15 + area.rate / 2 ? 'High' : urgent < 0.7 ? 'Medium' : 'Low',
    });
    if (failed) {
      tickets.push({
        summary: `[Sample] Incident after change #${n}`,
        labels: [area.name, SAMPLE_LABEL, 'incident'],
        priority: 'High',
      });
    }
  }
  return tickets;
}
