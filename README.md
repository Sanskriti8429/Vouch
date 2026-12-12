# Vouch

**Spend human review where it matters.**

Vouch is an Atlassian Forge app for software teams that assign Jira work to AI agents. It helps decide which work needs a human review, and why.

> **Status: in development.** This README describes the planned product. Features are ticked in the [Roadmap](#roadmap) once they work.

## The problem

Teams cannot review everything agents do with equal care. A typo fix and a change to login code should not get the same scrutiny. And if "safe" work is never checked, a team never learns when that judgement was wrong.

## How it works

1. A Jira ticket is assigned to an AI agent.
2. Vouch collects context: components, linked incidents, related Confluence decisions and labels.
3. It marks the ticket **Cleared**, **Needs review** or **Humans only**, with plain-language reasons.
4. A workflow validator stops held tickets from closing without approval.
5. A backtest compares review effort against problems caught.
6. Review outcomes update the risk estimates. A person approves any rule change.

## The algorithm: audit-aware review budgeting

1. **Graph risk.** Personalised PageRank runs from past incidents over tickets and components, with recent incidents weighted more. The score is converted into a starting failure chance, `p0`. Vouch replays older history to check whether this predicts later incidents better than a simple incident count, and uses the count unless the graph is clearly better.
2. **Agent record.** `p = (k * p0 + n * f) / (k + n)`
   - `n`: past reviews of this agent in this area
   - `f`: weighted failure rate from those reviews
   - `k`: how much to trust the graph estimate
3. **Review budget.** Tickets are ranked by `p * impact / reviewMinutes` and picked until the time is used up.
4. **Optional random audits.** Off by default. When on, a small share of unpicked tickets is reviewed anyway, and each result is weighted by `1 / audit probability` when calculating `f`. This is insurance against blind spots and has a cost: in our simulations it caught more of them but fewer failures overall.

These are established methods. Vouch applies them together to Jira and Confluence context.

**Limits:** estimates are weak when there is little history. Simulation results show how the method behaves under stated assumptions, not real-world performance.

## Tech stack

| Part | Choice |
|---|---|
| Platform | Atlassian Forge |
| Language | TypeScript |
| Interface | Forge UI Kit |
| Data | Jira and Confluence REST APIs |
| Storage | Forge key-value store |
| Agent | `rovo:agent` with actions |
| External AI tools | `rovo:mcp` |
| Tests | Vitest |

## Setup

These steps apply once the app code is in the repository.

```bash
npm install -g @forge/cli
npm install
forge login
forge register
forge deploy -e development
forge install -e development
npm test
```

You need a current Node.js LTS release and an Atlassian developer site.

## Roadmap

- [x] Risk engine with tests
- [x] Review budget and optional random audits
- [x] Simulation comparing random review, priority labels and risk budgeting with and without audits
- [ ] Jira and Confluence context collection
- [ ] Issue panel showing each decision and its reasons
- [ ] Project page with rules and backtest
- [ ] Workflow validator
- [ ] Clear behaviour when a project has no history
- [ ] Sample data loader
- [ ] Rovo agent and MCP tools
- [ ] Least-privilege permissions review
