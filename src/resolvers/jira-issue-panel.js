import Resolver from '@forge/resolver';
import { reviewTicket, ticketStatus } from '../jira/approvals';

const resolver = new Resolver();

resolver.define('getDecision', ({ context }) => ticketStatus(context.extension.issue.key, { brief: true }));

resolver.define('review', ({ context, payload }) =>
  reviewTicket(context.extension.issue.key, context.accountId, payload.outcome, payload.note),
);

export const handler = resolver.getDefinitions();
