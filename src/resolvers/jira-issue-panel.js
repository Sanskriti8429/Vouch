import Resolver from '@forge/resolver';
import { assessTicket } from '../jira/assess';

const resolver = new Resolver();

resolver.define('getDecision', ({ context }) => assessTicket(context.extension.issue.key));

export const handler = resolver.getDefinitions();
