import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, DynamicTable, Heading, Inline, LineChart, Link, Lozenge, SectionMessage, Select, Spinner, Stack,
  Tab, TabList, TabPanel, Tabs, Text, Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const MIN_PROBLEMS = 5;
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

const Queue = ({ data }) => {
  const count = (test) => data.rows.filter(test).length;
  return (
    <Stack space="space.200">
      <Inline space="space.200">
        <Count label="Waiting for a person" value={count((r) => r.state === 'waiting' || r.state === 'outdated')} />
        <Count label="Approved" value={count((r) => r.state === 'approved')} />
        <Count label="Cleared" value={count((r) => r.level === 'cleared')} />
        <Count label="Assigned to agents" value={count((r) => r.agent)} />
      </Inline>
      <DynamicTable
        head={{ cells: cells('Ticket', 'Title', 'Decision', 'Review', 'Main reason') }}
        rowsPerPage={15}
        emptyView="No open tickets."
        rows={data.rows.map((r) => ({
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
        judged using only earlier history, with its labels, components and assignee as they are today.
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
  // Picking at random catches about the same share of problems as the share of work it reviews.
  const points = new Map(data.curve.map((p) => [share(p), Math.round((100 * p.caught) / p.problems)]));
  const chart = [...points]
    .sort(([a], [b]) => a - b)
    .flatMap(([held, caught]) => [
      { held: `${held}%`, caught, rule: 'Vouch' },
      { held: `${held}%`, caught: held, rule: 'Picking at random' },
    ]);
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
        title="Share of problems caught (%) for each share of work reviewed"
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
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    invoke('getProjects').then(setProjects).catch(() => setNotice({ kind: 'error', text: 'Could not load projects.' }));
  }, []);

  const draft = () => ({ sensitive: areas.split(',').map((a) => a.trim()).filter(Boolean), threshold: strictness.value });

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

  const open = (option) =>
    attempt('Loading project...', async () => {
      setProject(option);
      setQueue(null);
      setResults(null);
      const projectKey = option.value;
      const [{ rules, canEdit: editable }, overview, backtest] = await Promise.all([
        invoke('getRules', { projectKey }),
        invoke('getOverview', { projectKey }),
        invoke('getBacktest', { projectKey }),
      ]);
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
    }, 'Could not refresh the queue.');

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
      {queue && results && (
        <Tabs id="vouch">
          <TabList>
            <Tab>Review queue</Tab>
            <Tab>Rules and backtest</Tab>
          </TabList>
          <TabPanel>
            <Box paddingBlockStart="space.200">
              <Stack space="space.200">
                <Inline>
                  <Button onClick={refresh} isDisabled={Boolean(busy)}>Refresh</Button>
                </Inline>
                <Queue data={queue} />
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
