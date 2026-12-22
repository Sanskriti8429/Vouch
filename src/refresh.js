import { refreshDue } from './jira/data';

// Forge allows a scheduled function about 25 seconds, so stop starting new projects after 15.
export const handler = () => refreshDue(15000);
