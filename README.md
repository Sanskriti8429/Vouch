# Vouch

**Spend human review where it matters.**

Vouch is an Atlassian Forge app for software teams that hand more work to AI agents and cannot check all of it equally. For each Jira ticket it says how much human attention it needs and why, records who approved it, and shows what its rules would have caught in the past.

## Features

- **Decision on every ticket.** An issue panel shows **Cleared**, **Needs review** or **Humans only**, with plain-language reasons.
- **Recorded approval.** A person approves a held ticket. Vouch stores who and when. The assignee cannot approve their own ticket, and the approval expires if the title, components, labels or decision change.
- **Backtest.** A project page replays past tickets and compares how many each rule would have held, and how many problem tickets it would have caught.
- **Sample data.** One click creates made-up history in a test project.
- **Rovo agent.** Ask why a ticket was held, or what the rules would have caught.
- **MCP tools.** The same two actions are declared through `rovo:mcp`. They have not yet been tested with an external client.

## How a decision is made

A ticket's *areas* are its components and labels.

| If | Decision |
|---|---|
| Labelled `humans-only` | Humans only |
| No component or label | Needs review |
| Touches a sensitive area (login, authentication, payments, billing, security) that has had incidents | Humans only |
| Touches a sensitive area, or an area with a high estimated risk | Needs review |
| Otherwise | Cleared |

Risk for an area comes from past incidents, weighting recent ones more. Vouch also tries a graph method (Personalised PageRank over areas that appear together) and uses it only if it predicted later incidents clearly better than a simple count.

## How to teach Vouch about your history

- Label incident tickets `incident`.
- Label a ticket that caused a problem `caused-incident`, or link it to the incident.

## Limits

- Vouch advises and records. It does not stop a ticket being closed.
- It assesses every ticket, whether a person or an agent is working on it.
- It does not yet learn from review outcomes.
- Editing only the description does not expire an approval.
- The ticket panel reads the newest 100 tickets and 100 incidents. The backtest reads the newest 500.
- The backtest uses each ticket's labels and components as they are today.
- The risk estimate is a rule of thumb, not a measured probability.

## Simulation

`npm run simulate` compares review strategies on generated data, and `npm run graph-test` compares the graph with a simple count. These explore ideas beyond what the app does today, including review budgets and random audits. The results depend on the assumptions in the code and are not evidence of real-world performance.

## Built with

Atlassian Forge (UI Kit, resolvers, key-value storage, `rovo:agent`, `action`, `rovo:mcp`), the Jira REST API, TypeScript and Vitest.

## Development

Requires Node.js 22 or 24 and the Forge CLI. To run your own copy, `forge register` gives the app your own ID.

```bash
npm install
npm test
forge register
forge deploy
forge install
```

[Privacy policy](PRIVACY.md)
