# Vouch privacy policy

Last updated: 13 December 2026

Vouch is an Atlassian Forge app, developed by Sanskriti Jain, that helps teams decide which Jira work needs human review.

## What Vouch reads

With the permissions of the person using it, Vouch reads Jira projects and work items: titles, descriptions, work types, labels, components, priority, assignee, creation date and links between items. It uses them to make and explain review decisions.

## What Vouch stores

When someone reviews a work item, Vouch stores:

- the reviewer's Atlassian account ID
- the date and time of the review
- whether it was approved or sent back, and the reason typed when sending it back
- a copy of the work item's title, labels, components and review decision, to detect later changes

For learning from reviews, Vouch also keeps a history of reviews: the work item's ID, its labels and components, whether it was assigned to an agent, the outcome, the time and the reason typed when sending work back. This history holds no account IDs. Send-back reasons are shown to people and agents working on tickets in the same areas of that project, so do not put personal or secret information in them.

Vouch also saves each work item's current decision on the work item itself, as an app property called `vouch`: the decision (cleared, needs review or humans only), the review state, whether an agent is assigned, the first reason, and the work item's areas. It holds no account IDs. It exists so Jira can search and report on decisions, and it is visible to anyone who can read the work item's properties.

When a project administrator changes a project's review rules, Vouch also stores the chosen sensitive area words and strictness level for that project.

If a project administrator saves decisions to Jira, Vouch also remembers that the project is on that list and refreshes its decisions once a day. This is kept in Atlassian's Forge app storage. Vouch stores no names, email addresses or passwords.

When someone marks a warning useful or not relevant, Vouch stores the two work items involved and the answer, without who answered. Descriptions are compared in memory and are not stored.

## What Vouch creates

If you tick tickets in "Try on your history" and save, Vouch adds or removes the label `caused-incident` on those work items, as you. It changes nothing else on them and keeps no separate copy of your choices.

If you choose "Load sample data", Vouch creates made-up work items in the project you pick, labelled `vouch-sample`.

## Sharing

Vouch sends no data to servers outside Atlassian, and does not sell or share data with third parties. If you use the Vouch agent in Rovo, your conversation is processed by Atlassian under Atlassian's own terms.

## Retention and deletion

Review records and rules are kept while the app is installed. A project administrator can delete everything Vouch saved for a project at any time, on the Vouch page under Setup. This removes the project's rules, review history, warning votes and approvals, and the `vouch` property on its work items. It does not change work items, their labels, or the workflow rule. Do this before uninstalling, because Jira keeps work item properties after an app is removed. After uninstalling, Atlassian's Forge data retention rules apply to the rest. To ask for records to be deleted, contact us.

## Contact

sanskritijain8429@gmail.com
