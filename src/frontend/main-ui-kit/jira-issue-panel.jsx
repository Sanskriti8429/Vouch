import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, Inline, List, ListItem, Lozenge, SectionMessage, Spinner, Stack, Text, Textfield, User,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const LEVELS = {
  cleared: { label: 'Cleared', appearance: 'success' },
  review: { label: 'Needs review', appearance: 'moved' },
  humans: { label: 'Humans only', appearance: 'removed' },
};

const NEXT = {
  'not-needed': 'No review needed. This ticket can be closed.',
  waiting: 'Next: someone other than the assignee reviews the work.',
  outdated: 'Next: review it again.',
  changes: 'Next: make the changes, then ask for another review.',
  approved: 'Reviewed. This ticket can be closed.',
};

const App = () => {
  const [ticket, setTicket] = useState(null);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    invoke('getDecision').then(setTicket).catch(() => setFailed(true));
  }, []);

  const review = async (outcome) => {
    setSaving(true);
    setMessage('');
    try {
      const result = await invoke('review', { outcome, note });
      if (result.error) setMessage(result.error);
      else setTicket(result.status);
    } catch {
      setMessage('The review could not be saved.');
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
      <Text>{NEXT[ticket.state]}</Text>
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
      {ticket.state === 'changes' && (
        <SectionMessage appearance="warning" title="Sent back for changes">
          <Stack space="space.100">
            <Text>{ticket.note}</Text>
            <Inline space="space.100" alignBlock="center">
              <Text>By</Text>
              <User accountId={ticket.approvedBy} />
            </Inline>
          </Stack>
        </SectionMessage>
      )}
      {ticket.state === 'outdated' && (
        <SectionMessage appearance="warning">
          <Text>This ticket changed after it was reviewed. It needs another review.</Text>
        </SectionMessage>
      )}
      {['waiting', 'outdated', 'changes'].includes(ticket.state) && (
        <Stack space="space.100">
          <Textfield value={note} onChange={(e) => setNote(e.target.value)} placeholder="What needs to change?" />
          <Inline space="space.100">
            <Button appearance="primary" onClick={() => review('approved')} isDisabled={saving}>
              Approve after review
            </Button>
            <Button onClick={() => review('changes')} isDisabled={saving}>
              Send back
            </Button>
          </Inline>
        </Stack>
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
