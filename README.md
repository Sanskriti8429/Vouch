# Vouch

**Spend human review where it matters.**

Vouch is an Atlassian Forge app for software teams that hand more work to AI agents and cannot check all of it equally. For each Jira ticket it says how much human attention it needs and why, records who approved it, and shows what its rules would have caught in the past.

## Getting started

1. Install Vouch on your Jira site and open **Vouch** under Apps.
2. Choose a project and open **Try on your history**. It says whether the project has what Vouch needs and what to fix. Tick past tickets that caused a problem if you know them.
3. Open **Rules and backtest** to see what Vouch would have caught on your own history. A project administrator can set the sensitive areas and how strict to be, then apply them.
4. On the **Review queue** tab, press **Save decisions to Jira**, so decisions can be searched with JQL and are refreshed every day.
5. Under **Setup**, add the workflow rule **Vouch: review required** to the transition into Done, so held tickets wait for a person.
6. Open any ticket to see its decision in the Vouch panel, and the **Vouch dashboard** page in the project sidebar for the whole picture.

Questions and problems: see [SUPPORT.md](SUPPORT.md). Your data: see [PRIVACY.md](PRIVACY.md).

## Demo

[Watch the demo video](YOUR_YOUTUBE_URL) (about 3 minutes): the replay on a project's history, the ticket panel, a review that unblocks a held ticket, the Rovo agent, and the risk graph.

Every screen below uses made-up sample tickets (the **Load sample data** button creates them in a test project). They show how Vouch works and are not evidence about any real team.

**Replay on past tickets.** What the rules would have caught, compared with reviewing at random and with a priority rule.

![Dashboard replay](docs/dashboard.png)

**Risk graph.** Each area shows its risk as an arc and its past incidents as a number. Areas that share tickets are joined, and risk flows along the links.

![Risk graph](docs/risk-graph.png)

**Ticket panel.** The decision, the reasons, and similar past tickets that went wrong, with the words that matched.

![Ticket panel](docs/ticket-panel.png)

**Rovo agent.** Ask why a ticket was held.

![Rovo agent](docs/rovo-agent.png)

## Features

- **Decision on every ticket.** An issue panel shows **Cleared**, **Needs review** or **Humans only**, with plain-language reasons.
- **What went wrong last time.** On any ticket, Vouch finds past incidents, problem changes and sent-back work with similar wording (TF-IDF), shows the shared words, and ranks better as people mark warnings useful or not. No labels or setup needed.
- **Review brief.** The ticket panel shows what to check: past incidents in the same areas, changes that caused problems, and why earlier work there was sent back. Agents can ask for the same brief through Rovo before they start.
- **Recorded review.** A person approves a held ticket or sends it back with a reason. The assignee cannot review their own ticket, and the review expires if the title, components, labels or decision change.
- **Learning from reviews.** Vouch counts how often work is sent back in each area, separately for agents and people. With enough evidence it suggests trusting an area or always reviewing it, and a project administrator decides.
- **Block closing.** An administrator can add the workflow rule **Vouch: review required** to a transition, such as the one into Done. A held ticket cannot take it until a person approves.
- **Dashboard.** A project page opens with a replay of the project's own history: the share of problems a person would have seen against the share of tickets reviewed, compared with reviewing at random and with a simple priority rule. Below it are open work by decision, a ranked attention plan, and a risk graph where each area shows its risk as an arc and its past incidents as a number. Areas that share tickets are joined, and risk flows along those links. Select an area to see why it carries its risk, its linked areas, and its incidents. The replay says so plainly when there is too little history to mean anything.
- **Review queue.** One page lists a project's open tickets with their decisions and review status, waiting ones first.
- **Team rules.** A project administrator chooses the sensitive areas and how strict to be, tests them on past tickets, then applies them.
- **Review budget.** Say how much of the work a person can review. Vouch suggests a level, chosen on older tickets and checked on newer ones, charts problems caught against work reviewed, and points out areas that keep causing problems.
- **Stricter for agents.** A ticket assigned to an agent or app account is judged at the strict level.
- **Backtest.** Replays past tickets and compares how many each strictness level would have held, and how many problem tickets it would have caught.
- **Try it on your own history.** The Try on your history tab checks whether a project has what Vouch needs (enough tickets, components or labels on them, and tickets known to have caused a problem), says what is missing, and lets you tick past tickets that caused a problem. Saving adds the label `caused-incident` to the ones you ticked and nothing else. The replay then runs on your own project.
- **Decisions you can search in Jira.** Vouch saves each ticket's decision as a Jira property, so teams can filter, build boards and write Automation rules with JQL, for example `vouchLevel = humans AND vouchReview = waiting`. New tickets and edits to the title, labels, components or assignee update on their own, reviews update straight away, and a button on the Vouch page saves the decision for all open tickets.
- **Daily refresh and clean removal.** Saved decisions refresh once a day, and a project administrator can delete everything Vouch saved for a project from the Setup tab.
- **Sample data.** One click creates made-up history in a test project.
- **Rovo agent.** Ask why a ticket was held, what to watch out for before working on one, or what the rules would have caught.
- **MCP tools.** The same three actions are declared through `rovo:mcp`. They have not yet been tested with an external client.

## How a decision is made

A ticket's *areas* are its components and labels.

| If | Decision |
|---|---|
| Labelled `humans-only` | Humans only |
| No component or label | Needs review |
| Touches a sensitive area that has had incidents | Humans only |
| Touches a sensitive area, or an area whose estimated risk reaches the chosen level | Needs review |
| Otherwise | Cleared |

By default the sensitive areas are login, authentication, authorization, payments, billing and security, and the level is balanced.

## Earned trust

An area is suggested for trust only when the upper end of a 90% Wilson interval on its send-back rate is at most 20%, which takes at least 11 clean reviews. It is suggested as sensitive when at least 3 tickets were sent back and the lower end is at least 15%.

A ticket whose areas are all trusted is cleared, with three safeguards: sensitive areas are never cleared this way, one ticket in ten is still held as a spot check, and a newer incident in the area suspends the trust. Trust earned on people's work does not extend to agents.

## How risk is estimated

Risk for an area comes from past incidents, weighting recent ones more. Vouch also tries a graph method (Personalised PageRank over areas that appear together) and uses it only if it predicted later incidents clearly better than a simple count.

## Where the history comes from

Vouch needs no setup if your project already records incidents.

- **Incidents** are tickets with an incident work type, or labelled `incident`.
- **Problem tickets** are those linked to an incident, those that "cause" a bug, or those labelled `caused-incident`.
- **Areas** come from components and labels. Tickets with neither always need review.

## Limits

- Vouch blocks a ticket only on transitions where its workflow rule has been added. If it cannot check a ticket, it blocks, and an administrator can remove the rule.
- Agent detection relies on Jira marking the assignee as an app account. It has not been tested with a real agent.
- The review queue and the saved decisions cover the newest 300 open tickets.
- A ticket's saved decision is refreshed when it is created, when its title, labels, components or assignee change, and when it is reviewed. A new incident elsewhere can change what another ticket's decision would be, and that is picked up the next time the ticket is edited or in the daily refresh, which covers projects where decisions have been saved from the Vouch page.
- Matching compares words, not meaning: it misses problems described differently and can match on coincidence. English only.
- Decisions and warnings use the newest 100 tickets and 100 incidents, and Vouch does not read code. The backtest reads the newest 1,000 tickets.
- An agent gets the brief only if it asks for it.
- A review records what a person decided. It does not show whether that decision was right.
- Cleared tickets are not reviewed, apart from spot checks, so the review record says little about them.
- The backtest does not apply earned trust.
- Editing only the description does not expire a review.
- The backtest uses each ticket's labels, components and assignee as they are today.
- The risk estimate is a rule of thumb, not a measured probability.

## Simulation

`npm run simulate` compares review strategies on generated data, and `npm run graph-test` compares the graph with a simple count. These explore ideas beyond what the app does today, including random audits. The results depend on the assumptions in the code and are not evidence of real-world performance.

## Built with

Atlassian Forge (UI Kit, resolvers, key-value storage, `rovo:agent`, `action`, `rovo:mcp`, `jira:workflowValidator`), the Jira REST API, TypeScript and Vitest.

## Development

Requires Node.js 22 or 24 and the Forge CLI. To run your own copy, `forge register` gives the app your own ID.

```bash
npm install
npm test
npm run build:map   # only after changing the risk map
forge register
forge deploy
forge install
```

[Privacy policy](PRIVACY.md)
