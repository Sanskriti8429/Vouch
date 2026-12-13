import Resolver from '@forge/resolver';
import { approveTicket, ticketStatus } from '../jira/approvals';

const resolver = new Resolver();

resolver.define('getDecision', ({ context }) => ticketStatus(context.extension.issue.key));

resolver.define('approve', ({ context }) => approveTicket(context.extension.issue.key, context.accountId));

export const handler = resolver.getDefinitions();
