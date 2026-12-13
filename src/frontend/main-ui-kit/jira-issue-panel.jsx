import React, { useEffect, useState } from 'react';
import ForgeReconciler, { List, ListItem, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';

const LEVELS = {
  cleared: { label: 'Cleared', appearance: 'success' },
  review: { label: 'Needs review', appearance: 'moved' },
  humans: { label: 'Humans only', appearance: 'removed' },
};

const App = () => {
  const [decision, setDecision] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    invoke('getDecision').then(setDecision).catch(() => setFailed(true));
  }, []);

  if (failed) {
    return (
      <SectionMessage appearance="error">
        <Text>Vouch could not assess this ticket. Treat it as needing review.</Text>
      </SectionMessage>
    );
  }
  if (!decision) return <Spinner />;

  const level = LEVELS[decision.level];
  return (
    <Stack space="space.100">
      <Lozenge appearance={level.appearance}>{level.label}</Lozenge>
      <List type="unordered">
        {decision.reasons.map((reason) => (
          <ListItem key={reason}>
            <Text>{reason}</Text>
          </ListItem>
        ))}
      </List>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
