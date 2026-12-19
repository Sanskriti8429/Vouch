import Resolver from '@forge/resolver';
import { rateWarning, reviewTicket, ticketStatus } from '../jira/approvals';

const resolver = new Resolver();

resolver.define('getDecision', ({ context }) => ticketStatus(context.extension.issue.key, { brief: true }));

resolver.define('review', ({ context, payload }) =>
  reviewTicket(context.extension.issue.key, context.accountId, payload.outcome, payload.note),
);

resolver.define('rate', ({ context, payload }) =>
  rateWarning(context.extension.issue.key, payload.pastKey, payload.useful),
);

export const handler = resolver.getDefinitions();
