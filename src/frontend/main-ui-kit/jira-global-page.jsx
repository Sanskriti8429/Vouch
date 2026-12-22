import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, Checkbox, DynamicTable, Heading, Inline, LineChart, Link, Lozenge, SectionMessage, Select, Spinner, Stack,
  Tab, TabList, TabPanel, Tabs, Text, Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { MIN_TO_COMPARE as MIN_PROBLEMS } from '../../engine/readiness';

const percent = (part, whole) => (whole ? `${Math.round((100 * part) / whole)}%` : 'n/a');

const STRICTNESS = [
  { label: 'Strict: hold areas with almost any incident history', value: 0.12, row: 'Vouch, strict' },
  { label: 'Balanced: hold areas near or above average risk', value: 0.25, row: 'Vouch, balanced' },
  { label: 'Relaxed: hold only areas well above average risk', value: 0.4, row: 'Vouch, relaxed' },
];
const EXTRA_LEVELS = [0.08, 0.18, 0.32, 0.5, 0.65];
const optionFor = (value) =>
  STRICTNESS.find((s) => s.value === value) ??
  (EXTRA_LEVELS.includes(value) ? { label: `Custom level ${value}, from your review budget`, value } : STRICTNESS[1]);

const LEVELS = {
  cleared: { label: 'Cleared', appearance: 'success' },
  review: { label: 'Needs review', appearance: 'moved' },
  humans: { label: 'Humans only', appearance: 'removed' },
};
const STATES = {
  waiting: { label: 'Waiting', appearance: 'inprogress' },
  outdated: { label: 'Review again', appearance: 'moved' },
  approved: { label: 'Approved', appearance: 'success' },
  changes: { label: 'Sent back', appearance: 'removed' },
  'not-needed': { label: 'Not needed', appearance: 'default' },
};

const BUDGET_OPTIONS = [20, 30, 40, 50, 60, 80].map((n) => ({ label: `Up to ${n}% of tickets`, value: n / 100 }));

const cells = (...content) => content.map((c, i) => ({ key: String(i), content: c }));

const Count = ({ label, value }) => (
  <Box padding="space.150" backgroundColor="color.background.neutral">
    <Stack alignInline="center">
      <Heading as="h2">{value}</Heading>
      <Text>{label}</Text>
    </Stack>
  </Box>
);

const FILTERS = [
  { label: 'All open tickets', value: 'all', test: () => true },
  { label: 'Waiting for a person', value: 'waiting', test: (r) => ['waiting', 'outdated', 'changes'].includes(r.state) },
  { label: 'Assigned to agents', value: 'agents', test: (r) => r.agent },
];

const Queue = ({ data }) => {
  const [filter, setFilter] = useState(FILTERS[0]);
  const count = (test) => data.rows.filter(test).length;
  const shown = data.rows.filter(FILTERS.find((f) => f.value === filter.value).test);
  return (
    <Stack space="space.200">
      <Inline space="space.200">
        <Count label="Waiting for a person" value={count((r) => ['waiting', 'outdated', 'changes'].includes(r.state))} />
        <Count label="Approved" value={count((r) => r.state === 'approved')} />
        <Count label="Cleared" value={count((r) => r.level === 'cleared')} />
        <Count label="Assigned to agents" value={count((r) => r.agent)} />
      </Inline>
      <Select
        options={FILTERS.map(({ label, value }) => ({ label, value }))}
        value={{ label: filter.label, value: filter.value }}
        onChange={setFilter}
      />
      <DynamicTable
        head={{ cells: cells('Ticket', 'Title', 'Decision', 'Review', 'Main reason') }}
        rowsPerPage={15}
        emptyView="No tickets match."
        rows={shown.map((r) => ({
          key: r.key,
          cells: cells(
            <Link href={`/browse/${r.key}`} openNewTab>{r.key}</Link>,
            <Text>{r.summary}{r.agent ? ' (agent)' : ''}</Text>,
            <Lozenge appearance={LEVELS[r.level].appearance}>{LEVELS[r.level].label}</Lozenge>,
            <Lozenge appearance={STATES[r.state].appearance}>{STATES[r.state].label}</Lozenge>,
            <Text>{r.reason}</Text>,
          ),
        }))}
      />
      <Text>Open a ticket to see all reasons and approve it.{data.truncated ? ' Only the newest 100 open tickets are shown.' : ''}</Text>
    </Stack>
  );
};

const Results = ({ data, saved }) => {
  if (data.tickets === 0) return <Text>This project has no tickets to replay yet.</Text>;
  const mark = (name) => {
    const preset = STRICTNESS.find((s) => s.row === name);
    if (!preset) return name;
    const marks = [preset.value === data.threshold && 'selected', preset.value === saved && 'saved level'].filter(Boolean);
    return marks.length ? `${name} (${marks.join(', ')})` : name;
  };
  const rows = [...data.policies];
  if (!STRICTNESS.some((s) => s.value === data.threshold)) {
    const point = data.curve.find((p) => p.threshold === data.threshold);
    if (point) rows.unshift({ name: 'Vouch, your level (selected)', held: point.held, caught: point.caught });
  }
  return (
    <Stack space="space.150">
      {data.sample && (
        <SectionMessage appearance="information">
          <Text>
            This includes sample tickets that are made up, with risk differing by area on purpose. The figures show
            how the page works. They are not evidence about your team.
          </Text>
        </SectionMessage>
      )}
      {data.problems < MIN_PROBLEMS && (
        <SectionMessage appearance="warning">
          <Text>
            Problem tickets found: {data.problems}. That is too few to compare rules. Link tickets to the incidents
            they caused, or label them caused-incident.
          </Text>
        </SectionMessage>
      )}
      <DynamicTable
        head={{ cells: cells('Rule', 'Tickets held for a person', 'Problem tickets caught') }}
        rows={rows.map((p) => ({
          key: p.name,
          cells: cells(
            mark(p.name),
            `${percent(p.held, data.tickets)} (${p.held} of ${data.tickets})`,
            `${percent(p.caught, data.problems)} (${p.caught} of ${data.problems})`,
          ),
        }))}
      />
      <Text>
        Holding tickets at random would catch about the same share of problems as the share it holds. Each ticket is
        judged using only earlier history, with its labels, components and assignee as they are today. Trust
        earned through reviews is not applied here.
        {data.truncated ? ' Only the newest 500 tickets were used.' : ''}
      </Text>
    </Stack>
  );
};

const Budget = ({ data, budget, onBudget, onUse, onAddArea }) => {
  if (data.tickets === 0 || data.problems === 0) {
    return <Text>A review budget needs past tickets, including some that caused problems.</Text>;
  }
  const chosen = data.budgets.find((b) => b.budget === budget.value)?.recommendation;
  const share = (point) => Math.round((100 * point.held) / point.tickets);
  // Evenly spaced review budgets, so the slopes are true. Budgets no level can meet are left out.
  const chart = [30, 40, 50, 60, 70, 80].flatMap((limit) => {
    const fits = data.curve.filter((p) => share(p) <= limit);
    if (fits.length === 0) return [];
    const best = Math.max(...fits.map((p) => p.caught));
    return [
      { held: `${limit}%`, caught: Math.round((100 * best) / data.curve[0].problems), rule: 'Vouch' },
      { held: `${limit}%`, caught: limit, rule: 'Picking at random' },
    ];
  });
  return (
    <Stack space="space.150">
      <Text>How much of your team's work can a person review?</Text>
      <Select options={BUDGET_OPTIONS} value={budget} onChange={onBudget} />
      {chosen ? (
        <SectionMessage appearance="success">
          <Stack space="space.100" alignInline="start">
            <Text>
              Suggested level {chosen.threshold}. Chosen from your older tickets, then checked on the newest{' '}
              {chosen.checkedOn.tickets}: it held {chosen.checkedOn.held} and caught {chosen.checkedOn.caught} of{' '}
              {chosen.checkedOn.problems} problem tickets.
              {chosen.checkedOn.problems < MIN_PROBLEMS ? ' That is too few to rely on.' : ''}
            </Text>
            <Button onClick={() => onUse(chosen.threshold)}>Try this level</Button>
          </Stack>
        </SectionMessage>
      ) : (
        <SectionMessage appearance="warning">
          <Text>
            No level fits this budget. Sensitive areas and tickets without a component or label are always held.
          </Text>
        </SectionMessage>
      )}
      <LineChart
        title="Problems caught (%) if you can review up to this share of work"
        data={chart}
        xAccessor="held"
        yAccessor="caught"
        colorAccessor="rule"
      />
      {data.suggestedAreas.map((a) => (
        <Inline key={a.area} space="space.100" alignBlock="center">
          <Text>
            {a.area} caused problems in {a.problems} of {a.tickets} tickets.
          </Text>
          <Button onClick={() => onAddArea(a.area)}>Mark as sensitive</Button>
        </Inline>
      ))}
    </Stack>
  );
};

const ACTIONS = {
  trust: { button: 'Trust this area', text: 'Clear it without review' },
  untrust: { button: 'Remove trust', text: 'Send it back to review' },
  sensitive: { button: 'Mark as sensitive', text: 'Always review it' },
};
const who = (agent) => (agent ? 'agent work' : "people's work");

const Learning = ({ data, canEdit, busy, onApply, onRemove, onSample, showSample }) => {
  const trusted = [
    ...(data.rules.trusted ?? []).map((t) => ({ ...t, agent: false })),
    ...(data.rules.agentTrusted ?? []).map((t) => ({ ...t, agent: true })),
  ];
  return (
    <Stack space="space.200">
      <Text>
        Vouch counts how often reviewed work is sent back, separately for agents and people. An area earns trust only
        with enough clean reviews, about 11 in a row at least. You decide whether to apply a suggestion.
      </Text>
      {data.sample && (
        <SectionMessage appearance="information">
          <Text>This includes made-up sample reviews. They are not evidence about your team.</Text>
        </SectionMessage>
      )}
      <Heading as="h3">Suggestions</Heading>
      {data.suggestions.length === 0 && <Text>Nothing to suggest yet.</Text>}
      {data.suggestions.map((s) => (
        <Inline key={`${s.area}-${s.agent}`} space="space.100" alignBlock="center">
          <Text>
            {ACTIONS[s.action].text}: {s.area}, {who(s.agent)}. Sent back {s.sentBack} of {s.reviewed} times.
          </Text>
          <Button onClick={() => onApply(s)} isDisabled={busy || !canEdit}>{ACTIONS[s.action].button}</Button>
        </Inline>
      ))}
      {trusted.length > 0 && <Heading as="h3">Trusted areas</Heading>}
      {trusted.map((t) => (
        <Inline key={`${t.area}-${t.agent}`} space="space.100" alignBlock="center">
          <Text>{t.area}, {who(t.agent)}, since {new Date(t.since).toLocaleDateString()}</Text>
          <Button onClick={() => onRemove(t)} isDisabled={busy || !canEdit}>Remove trust</Button>
        </Inline>
      ))}
      <Heading as="h3">Review record</Heading>
      <DynamicTable
        head={{ cells: cells('Area', 'Work by', 'Reviewed', 'Sent back') }}
        emptyView="No reviews yet. Approve or send back a held ticket to start the record."
        rows={data.areas.map((a) => ({
          key: `${a.area}-${a.agent}`,
          cells: cells(a.area, a.agent ? 'Agents' : 'People', String(a.reviewed), String(a.sentBack)),
        }))}
      />
      {showSample && (
        <Inline>
          <Button onClick={onSample} isDisabled={busy || !canEdit}>Add or refresh sample reviews</Button>
        </Inline>
      )}
    </Stack>
  );
};

const History = ({ project, data, candidates, marks, changes, onToggle, onSave, busy }) => {
  const state = data?.readiness;
  const count = changes.add.length + changes.remove.length;
  return (
    <Stack space="space.200">
      <Heading as="h3">{`Can Vouch measure ${project.label}?`}</Heading>
      <Text>
        Vouch reads this project's tickets and replays them, judging each ticket only by the tickets before it. It
        changes nothing unless you save the list further down.
      </Text>
      {!state && <Text>The check is not available right now. Try refreshing.</Text>}
      {state && (
        <SectionMessage appearance={state.ready ? 'success' : 'warning'}>
          <Text>
            {state.ready
              ? 'This project is ready. Open Rules and backtest to see what Vouch would have caught on your own history.'
              : 'Not ready yet. Fix the items marked Needs work, then the replay will mean something.'}
          </Text>
        </SectionMessage>
      )}
      {state &&
        state.checks.map((check) => (
          <Stack key={check.id} space="space.050">
            <Inline space="space.100" alignBlock="center">
              <Lozenge appearance={check.ok ? 'success' : 'moved'} isBold>{check.ok ? 'Ready' : 'Needs work'}</Lozenge>
              <Text weight="bold">{check.title}</Text>
            </Inline>
            {!check.ok && <Text>{check.fix}</Text>}
          </Stack>
        ))}
      <Heading as="h3">Mark tickets that led to a problem</Heading>
      <Text>
        Tick finished tickets whose change caused an outage, a bug or a rollback. Saving adds the label caused-incident
        to the ones you ticked, and unticking one later removes it. Tickets already linked to an incident are counted
        without you doing anything.
      </Text>
      {candidates === null && <Text>The ticket list could not be loaded.</Text>}
      {candidates && candidates.length === 0 && <Text>This project has no tickets yet.</Text>}
      {candidates &&
        candidates.map((c) => (
          <Checkbox
            key={c.key}
            label={`${c.key}  ${c.summary}${c.areas.length ? `  (${c.areas.join(', ')})` : ''}${c.linked ? '  - already counted, linked to an incident' : ''}`}
            isChecked={c.linked ? true : Boolean(marks[c.key])}
            isDisabled={c.linked || busy}
            onChange={() => onToggle(c.key)}
          />
        ))}
      {candidates && candidates.length > 0 && (
        <Inline>
          <Button appearance="primary" onClick={onSave} isDisabled={busy || count === 0}>
            {count === 0 ? 'Nothing to save' : `Save ${count} change${count === 1 ? '' : 's'}`}
          </Button>
        </Inline>
      )}
    </Stack>
  );
};

const Setup = ({ project, canEdit, busy, confirmDelete, setConfirmDelete, onDelete }) => (
  <Stack space="space.200">
    <Heading as="h3">Block closing until a person approves</Heading>
    <Text>
      Vouch can stop a held ticket moving to Done until someone approves it in the Vouch panel. It is a rule on a
      workflow transition, so you add it once for each project:
    </Text>
    <Text>1. Open the project's settings and choose Workflows.</Text>
    <Text>2. Edit the workflow and select the transition into Done (or any transition you want to guard).</Text>
    <Text>3. Open Validators (in some projects this is called Rules) and add "Vouch: review required".</Text>
    <Text>4. Publish the workflow. Tickets that need a person now stay put until they are approved.</Text>
    <Text>
      Vouch blocks a ticket if it cannot check it, so nothing slips through unseen. A Jira administrator can remove the
      rule at any time.
    </Text>
    <Heading as="h3">Search decisions in Jira</Heading>
    <Text>
      On the Review queue tab, press "Save decisions to Jira". After that every ticket carries its decision, and new
      or edited tickets update on their own. Search with JQL, for example: vouchLevel = humans AND vouchReview =
      waiting
    </Text>
    <Heading as="h3">Your data</Heading>
    <Text>
      Vouch keeps the project's rules, review history, warning votes and approvals, and a small property on each
      ticket. Deleting removes all of it for this project. It does not touch your tickets, their labels such as
      caused-incident, or the workflow rule. Do this before uninstalling, because Jira keeps ticket properties after an
      app is removed.
    </Text>
    {!canEdit && <Text>Only a project administrator can delete this data.</Text>}
    {canEdit && !confirmDelete && (
      <Inline>
        <Button appearance="danger" onClick={() => setConfirmDelete(true)} isDisabled={busy}>
          {`Delete Vouch data for ${project.label}`}
        </Button>
      </Inline>
    )}
    {canEdit && confirmDelete && (
      <SectionMessage appearance="warning" title="Delete everything Vouch saved for this project?">
        <Stack space="space.100" alignInline="start">
          <Text>This cannot be undone. Reviews, earned trust and approvals are lost, and held tickets will need review again.</Text>
          <Inline space="space.100">
            <Button appearance="danger" onClick={onDelete} isDisabled={busy}>Yes, delete it</Button>
            <Button onClick={() => setConfirmDelete(false)}>Cancel</Button>
          </Inline>
        </Stack>
      </SectionMessage>
    )}
  </Stack>
);

const App = () => {
  const [projects, setProjects] = useState(null);
  const [project, setProject] = useState(null);
  const [queue, setQueue] = useState(null);
  const [saved, setSaved] = useState(null);
  const [canEdit, setCanEdit] = useState(false);
  const [areas, setAreas] = useState('');
  const [strictness, setStrictness] = useState(STRICTNESS[1]);
  const [results, setResults] = useState(null);
  const [budget, setBudget] = useState(BUDGET_OPTIONS[3]);
  const [learning, setLearning] = useState(null);
  const [candidates, setCandidates] = useState(null);
  const [marks, setMarks] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [trust, setTrust] = useState({ trusted: [], agentTrusted: [] });
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    invoke('getProjects').then(setProjects).catch(() => setNotice({ kind: 'error', text: 'Could not load projects.' }));
  }, []);

  const draft = () => ({
    sensitive: areas.split(',').map((a) => a.trim()).filter(Boolean),
    threshold: strictness.value,
    ...trust,
  });

  const attempt = async (label, work, failure) => {
    setBusy(label);
    setNotice(null);
    try {
      await work();
    } catch {
      setNotice({ kind: 'error', text: failure });
    } finally {
      setBusy('');
    }
  };

  const loadMarks = (list) => {
    setCandidates(list);
    setMarks(Object.fromEntries(list.map((c) => [c.key, c.marked])));
  };

  const changes = {
    add: (candidates ?? []).filter((c) => !c.marked && !c.linked && marks[c.key]).map((c) => c.key),
    remove: (candidates ?? []).filter((c) => c.marked && !marks[c.key]).map((c) => c.key),
  };

  const saveMarks = () =>
    attempt('Updating tickets...', async () => {
      const projectKey = project.value;
      const result = await invoke('setProblems', { projectKey, ...changes });
      const [list, replay] = await Promise.all([invoke('getCandidates', { projectKey }), invoke('getBacktest', { projectKey })]);
      loadMarks(list);
      setResults(replay);
      setNotice(
        result.failed.length
          ? { kind: 'warning', text: `Updated ${result.done} tickets. Jira would not let you change ${result.failed.join(', ')}.` }
          : { kind: 'success', text: `Updated ${result.done} ticket${result.done === 1 ? '' : 's'}. The checks and the replay now use them.` },
      );
    }, 'Could not update the tickets.');

  const syncDecisions = () =>
    attempt('Saving decisions to Jira...', async () => {
      const result = await invoke('syncProject', { projectKey: project.value });
      if (result.error) {
        setNotice({ kind: 'error', text: result.error });
        return;
      }
      setNotice(
        result.failed
          ? { kind: 'warning', text: `Saved ${result.tickets - result.failed} of ${result.tickets} tickets. Jira refused the rest.` }
          : { kind: 'success', text: `Saved the decision on ${result.tickets} open tickets. They refresh every day. Search them in Jira, for example: vouchLevel = humans AND vouchReview = waiting` },
      );
    }, 'Could not save the decisions.');

  const deleteData = () =>
    attempt('Deleting Vouch data...', async () => {
      setConfirmDelete(false);
      const result = await invoke('deleteData', { projectKey: project.value });
      if (result.error) {
        setNotice({ kind: 'error', text: result.error });
        return;
      }
      await open(project);
      setNotice(
        result.more
          ? { kind: 'warning', text: `Cleared ${result.tickets} tickets. There are more, so press delete again to finish.` }
          : { kind: 'success', text: `Deleted Vouch's saved settings, reviews and votes for ${project.label}, and the decision saved on ${result.tickets} tickets.` },
      );
    }, 'Could not delete the data.');

  const open = (option) =>
    attempt('Loading project...', async () => {
      setProject(option);
      setQueue(null);
      setResults(null);
      setLearning(null);
      setCandidates(null);
      const projectKey = option.value;
      const [rulesResult, overviewResult, backtestResult, learnedResult, candidatesResult] = await Promise.allSettled([
        invoke('getRules', { projectKey }),
        invoke('getOverview', { projectKey }),
        invoke('getBacktest', { projectKey }),
        invoke('getLearning', { projectKey }),
        invoke('getCandidates', { projectKey }),
      ]);
      // The queue and rules are essential. The backtest and learning tabs can fail without hiding them.
      if (rulesResult.status !== 'fulfilled' || overviewResult.status !== 'fulfilled') throw new Error('load');
      const { rules, canEdit: editable } = rulesResult.value;
      const overview = overviewResult.value;
      const backtest =
        backtestResult.status === 'fulfilled'
          ? backtestResult.value
          : { tickets: 0, problems: 0, policies: [], curve: [], budgets: [], suggestedAreas: [], threshold: rules.threshold };
      const learned =
        learnedResult.status === 'fulfilled' ? learnedResult.value : { areas: [], suggestions: [], rules, sample: false };
      if (backtestResult.status !== 'fulfilled' || learnedResult.status !== 'fulfilled') {
        setNotice({ kind: 'warning', text: 'Part of this project could not be read, so some figures are missing. Try refreshing.' });
      }
      setLearning(learned);
      if (candidatesResult.status === 'fulfilled') loadMarks(candidatesResult.value);
      setTrust({ trusted: rules.trusted ?? [], agentTrusted: rules.agentTrusted ?? [] });
      setSaved(rules.threshold);
      setCanEdit(editable);
      setAreas(rules.sensitive.join(', '));
      setStrictness(optionFor(rules.threshold));
      setQueue(overview);
      setResults(backtest);
    }, 'Could not load this project.');

  const refresh = () =>
    attempt('Refreshing...', async () => {
      setQueue(await invoke('getOverview', { projectKey: project.value }));
      setLearning(await invoke('getLearning', { projectKey: project.value }));
    }, 'Could not refresh the queue.');

  // Changes one thing in the saved rules, leaving any untested edits out.
  const changeRules = (change, message) =>
    attempt('Saving rules...', async () => {
      const projectKey = project.value;
      const { rules } = await invoke('getRules', { projectKey });
      const result = await invoke('saveRules', { projectKey, rules: change(rules) });
      if (result.error) {
        setNotice({ kind: 'error', text: result.error });
        return;
      }
      setAreas(result.rules.sensitive.join(', '));
      setTrust({ trusted: result.rules.trusted ?? [], agentTrusted: result.rules.agentTrusted ?? [] });
      const [overview, learned] = await Promise.all([
        invoke('getOverview', { projectKey }),
        invoke('getLearning', { projectKey }),
      ]);
      setQueue(overview);
      setLearning(learned);
      setNotice({ kind: 'success', text: message });
    }, 'Could not save the rules.');

  const listFor = (agent) => (agent ? 'agentTrusted' : 'trusted');
  const removeTrust = ({ area, agent }) =>
    changeRules(
      (rules) => ({ ...rules, [listFor(agent)]: (rules[listFor(agent)] ?? []).filter((t) => t.area !== area) }),
      `Removed trust in ${area}.`,
    );
  const apply = (suggestion) => {
    const { action, area, agent } = suggestion;
    if (action === 'untrust') return removeTrust(suggestion);
    if (action === 'sensitive') {
      return changeRules((rules) => ({ ...rules, sensitive: [...rules.sensitive, area] }), `${area} is now always reviewed.`);
    }
    return changeRules(
      (rules) => ({
        ...rules,
        [listFor(agent)]: [...(rules[listFor(agent)] ?? []), { area, since: new Date().toISOString() }],
      }),
      `${area} is now trusted. One in ten of its tickets is still reviewed, and a new incident suspends the trust.`,
    );
  };

  const sampleReviews = () =>
    attempt('Adding sample reviews...', async () => {
      const result = await invoke('addSampleReviews', { projectKey: project.value });
      if (result.error) setNotice({ kind: 'error', text: result.error });
      else {
        setLearning(result);
        setNotice({ kind: 'success', text: 'Sample reviews are in place. Open an api ticket to see their reasons in the brief.' });
      }
    }, 'Could not add the sample reviews.');

  const preview = () =>
    attempt('Replaying past tickets...', async () => {
      setResults(await invoke('getBacktest', { projectKey: project.value, rules: draft() }));
    }, 'Could not run the backtest.');

  const tryLevel = (threshold) => {
    const option = optionFor(threshold);
    setStrictness(option);
    return attempt('Replaying past tickets...', async () => {
      const rules = { ...draft(), threshold: option.value };
      setResults(await invoke('getBacktest', { projectKey: project.value, rules }));
    }, 'Could not run the backtest.');
  };

  const addArea = (area) => setAreas(areas ? `${areas}, ${area}` : area);

  const save = () =>
    attempt('Saving rules...', async () => {
      const projectKey = project.value;
      const result = await invoke('saveRules', { projectKey, rules: draft() });
      if (result.error) {
        setNotice({ kind: 'error', text: result.error });
        return;
      }
      setSaved(result.rules.threshold);
      setResults(await invoke('getBacktest', { projectKey }));
      setQueue(await invoke('getOverview', { projectKey }));
      setNotice({ kind: 'success', text: 'Saved. Every ticket in this project now follows these rules.' });
    }, 'Could not save the rules.');

  const addSample = () =>
    attempt('Adding sample tickets...', async () => {
      let done = 0;
      let total = 1;
      while (done < total) {
        const result = await invoke('addSample', { projectKey: project.value, offset: done });
        if (result.error) {
          setNotice({ kind: 'error', text: result.error });
          return;
        }
        ({ done, total } = result);
        setBusy(`Added ${done} of ${total} sample tickets...`);
      }
      // Jira search can take a moment to see new tickets.
      await new Promise((resolve) => setTimeout(resolve, 3000));
      await open(project);
    }, 'Could not add all the sample tickets.');

  return (
    <Stack space="space.200">
      <Text>Spend human review where it matters.</Text>
      {!project && (
        <SectionMessage appearance="information" title="How Vouch works">
          <Stack space="space.050">
            <Text>1. Set your rules and test them on past tickets.</Text>
            <Text>2. Every ticket is marked Cleared, Needs review or Humans only, with reasons.</Text>
            <Text>3. A person approves held work, or sends it back.</Text>
            <Text>4. Areas that keep passing review can earn trust.</Text>
            <Text>To stop held tickets being closed, add the workflow rule "Vouch: review required".</Text>
          </Stack>
        </SectionMessage>
      )}
      {projects ? <Select options={projects} onChange={open} placeholder="Choose a project" /> : <Spinner />}
      {busy && (
        <Inline space="space.100" alignBlock="center">
          <Spinner />
          <Text>{busy}</Text>
        </Inline>
      )}
      {notice && (
        <SectionMessage appearance={notice.kind}>
          <Text>{notice.text}</Text>
        </SectionMessage>
      )}
      {queue && results && learning && (
        <Tabs id="vouch">
          <TabList>
            <Tab>Review queue</Tab>
            <Tab>Try on your history</Tab>
            <Tab>Rules and backtest</Tab>
            <Tab>Learning from reviews</Tab>
            <Tab>Setup</Tab>
          </TabList>
          <TabPanel>
            <Box paddingBlockStart="space.200">
              <Stack space="space.200">
                <Inline>
                  <Button onClick={refresh} isDisabled={Boolean(busy)}>Refresh</Button>
                </Inline>
                <Queue data={queue} />
                <Stack space="space.100" alignInline="start">
                  <Text>
                    Make these decisions searchable in Jira. New and edited tickets update on their own. Then you can
                    filter, build boards and write Automation rules with JQL, for example: vouchLevel = humans AND
                    vouchReview = waiting
                  </Text>
                  <Button onClick={syncDecisions} isDisabled={Boolean(busy) || !canEdit}>
                    Save decisions to Jira
                  </Button>
                  {!canEdit && <Text>Only a project administrator can do this.</Text>}
                </Stack>
                {!results.sample && (
                  <Stack space="space.100" alignInline="start">
                    <Text>
                      Trying Vouch out? In an empty test project, this creates made-up tickets labelled vouch-sample.
                    </Text>
                    <Button onClick={addSample} isDisabled={Boolean(busy)}>
                      Load sample data into {project.label}
                    </Button>
                  </Stack>
                )}
              </Stack>
            </Box>
          </TabPanel>
          <TabPanel>
            <Box paddingBlockStart="space.200">
              <History
                project={project}
                data={results}
                candidates={candidates}
                marks={marks}
                changes={changes}
                onToggle={(key) => setMarks({ ...marks, [key]: !marks[key] })}
                onSave={saveMarks}
                busy={Boolean(busy)}
              />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box paddingBlockStart="space.200">
              <Stack space="space.200">
                <Heading as="h3">Start from your review budget</Heading>
                <Budget data={results} budget={budget} onBudget={setBudget} onUse={tryLevel} onAddArea={addArea} />
                <Heading as="h3">Your team's rules</Heading>
                <Text>Sensitive areas (components or labels, separated by commas). These always need a person.</Text>
                <Textfield value={areas} onChange={(e) => setAreas(e.target.value)} />
                <Text>How strict to be elsewhere. Tickets assigned to agents are always judged strictly.</Text>
                <Select options={STRICTNESS} value={strictness} onChange={setStrictness} />
                <Inline space="space.100">
                  <Button onClick={preview} isDisabled={Boolean(busy)}>Test on past tickets</Button>
                  <Button appearance="primary" onClick={save} isDisabled={Boolean(busy) || !canEdit}>
                    Use these rules
                  </Button>
                </Inline>
                {!canEdit && <Text>Only a project administrator can change the rules in use.</Text>}
                <Heading as="h3">What they would have caught</Heading>
                <Results data={results} saved={saved} />
              </Stack>
            </Box>
          </TabPanel>
          <TabPanel>
            <Box paddingBlockStart="space.200">
              <Learning
                data={learning}
                canEdit={canEdit}
                busy={Boolean(busy)}
                onApply={apply}
                onRemove={removeTrust}
                onSample={sampleReviews}
                showSample={results.sample}
              />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box paddingBlockStart="space.200">
              <Setup
                project={project}
                canEdit={canEdit}
                busy={Boolean(busy)}
                confirmDelete={confirmDelete}
                setConfirmDelete={setConfirmDelete}
                onDelete={deleteData}
              />
            </Box>
          </TabPanel>
        </Tabs>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
