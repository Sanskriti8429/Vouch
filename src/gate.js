import { checkTransition } from './jira/gate';

export const validate = (payload) => checkTransition(payload?.issue?.key);
