import { syncFromEvent } from './jira/sync';

export const handler = (event) => syncFromEvent(event);
