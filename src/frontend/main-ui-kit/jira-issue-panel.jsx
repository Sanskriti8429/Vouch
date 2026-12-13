import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, Inline, List, ListItem, Lozenge, SectionMessage, Spinner, Stack, Text, User,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const LEVELS = {
  cleared: { label: 'Cleared', appearance: 'success' },
  review: { label: 'Needs review', appearance: 'moved' },
  humans: { label: 'Humans only', appearance: 'removed' },
};

const App = () => {
  const [ticket, setTicket] = useState(null);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    invoke('getDecision').then(setTicket).catch(() => setFailed(true));
  }, []);

  const approve = async () => {
    setSaving(true);
    setMessage('');
    try {
      const result = await invoke('approve');
      if (result.error) setMessage(result.error);
      else setTicket(result.status);
    } catch {
      setMessage('The approval could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  if (failed) {
    return (
      <SectionMessage appearance="error">
        <Text>Vouch could not assess this ticket. Treat it as needing review.</Text>
      </SectionMessage>
    );
  }
  if (!ticket) return <Spinner />;

  const level = LEVELS[ticket.level];
  return (
    <Stack space="space.150">
      <Lozenge appearance={level.appearance}>{level.label}</Lozenge>
      <List type="unordered">
        {ticket.reasons.map((reason) => (
          <ListItem key={reason}>
            <Text>{reason}</Text>
          </ListItem>
        ))}
      </List>

      {ticket.state === 'approved' && (
        <SectionMessage appearance="success" title="Review recorded">
          <Inline space="space.100" alignBlock="center">
            <Text>Approved by</Text>
            <User accountId={ticket.approvedBy} />
            <Text>on {new Date(ticket.approvedAt).toLocaleString()}</Text>
          </Inline>
        </SectionMessage>
      )}
      {ticket.state === 'outdated' && (
        <SectionMessage appearance="warning">
          <Text>This ticket changed after it was approved. It needs another review.</Text>
        </SectionMessage>
      )}
      {(ticket.state === 'waiting' || ticket.state === 'outdated') && (
        <Button appearance="primary" onClick={approve} isDisabled={saving}>
          Approve after review
        </Button>
      )}
      {message && (
        <SectionMessage appearance="error">
          <Text>{message}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
