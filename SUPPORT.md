# Support

Contact: sanskritijain8429@gmail.com. Please include your Jira site name, the project key and what you expected to happen.

## Common questions

**A ticket shows no decision, or "needs review" for every ticket.**
Vouch groups work by components and labels. Tickets with neither always need review. Add components or labels such as `api`, `billing` or `login`.

**The replay says there is not enough history.**
Vouch needs about ten tickets and at least five known to have caused a problem to compare rules. Open the Try on your history tab. It lists what is missing and lets you mark the tickets that caused problems, or link tickets to the incident tickets they caused.

**A held ticket cannot be closed.**
That is the workflow rule working. Someone other than the assignee opens the Vouch panel on the ticket and approves it, or sends it back with a reason. A Jira administrator can remove the rule from the workflow at any time.

**The assignee cannot approve their own ticket.**
By design. Ask a teammate who can edit the ticket.

**A ticket needs approval again after I edited it.**
A review expires if the title, components, labels or decision change. Editing only the description does not expire it.

**Searching `vouchLevel` or `vouchReview` finds nothing.**
Press Save decisions to Jira on the Review queue tab (project administrators). New searchable properties can take a minute to appear in Jira's search.

**What does Vouch change in my tickets?**
It reads tickets. It writes a `vouch` property on each ticket once decisions are saved, and the label `caused-incident` only on tickets you tick and save in Try on your history. Nothing else.

**How do I remove Vouch completely?**
On the Vouch page, open Setup and delete the project's data, then uninstall the app. Remove the workflow rule from any workflow where you added it. See the privacy policy for what is deleted.

## Known limits

See the Limits section of the README. In particular, agent detection depends on Jira marking the assignee as an app account, and the replay reads the newest 1,000 tickets.
