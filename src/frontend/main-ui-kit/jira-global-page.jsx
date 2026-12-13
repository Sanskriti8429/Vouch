import React, { useEffect, useState } from 'react';
import ForgeReconciler, { DynamicTable, Heading, SectionMessage, Select, Spinner, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';

const MIN_PROBLEMS = 5;
const percent = (part, whole) => (whole ? `${Math.round((100 * part) / whole)}%` : 'n/a');

const head = {
  cells: [
    { key: 'policy', content: 'Rule' },
    { key: 'held', content: 'Tickets held for a person' },
    { key: 'caught', content: 'Problem tickets caught' },
  ],
};

const Results = ({ data }) => {
  if (data.tickets === 0) return <Text>This project has no tickets to replay yet.</Text>;
  const rows = data.policies.map((p) => ({
    key: p.name,
    cells: [
      { key: 'policy', content: p.name },
      { key: 'held', content: `${percent(p.held, data.tickets)} (${p.held} of ${data.tickets})` },
      { key: 'caught', content: `${percent(p.caught, data.problems)} (${p.caught} of ${data.problems})` },
    ],
  }));
  return (
    <Stack space="space.200">
      {data.problems < MIN_PROBLEMS && (
        <SectionMessage appearance="warning">
          <Text>
            Only {data.problems} problem tickets found, which is too few to compare rules. Link tickets to the
            incidents they caused, or label them caused-incident.
          </Text>
        </SectionMessage>
      )}
      <DynamicTable head={head} rows={rows} />
      <Text>
        Holding tickets at random would catch about the same share of problems as the share it holds. Each ticket
        is judged using only earlier history, with its labels and components as they are today.
        {data.truncated ? ' Only the newest 500 tickets were used.' : ''}
      </Text>
    </Stack>
  );
};

const App = () => {
  const [projects, setProjects] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    invoke('getProjects').then(setProjects).catch(() => setError('Could not load projects.'));
  }, []);

  const run = (option) => {
    setLoading(true);
    setError('');
    setData(null);
    invoke('getBacktest', { projectKey: option.value })
      .then(setData)
      .catch(() => setError('Could not run the backtest for this project.'))
      .finally(() => setLoading(false));
  };

  return (
    <Stack space="space.200">
      <Heading as="h2">What would these rules have caught?</Heading>
      <Text>Choose a project to replay its past tickets.</Text>
      {projects ? <Select options={projects} onChange={run} placeholder="Choose a project" /> : <Spinner />}
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {loading && <Spinner />}
      {data && <Results data={data} />}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
