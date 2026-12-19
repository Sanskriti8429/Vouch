import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, Heading, Inline, Link, List, ListItem, Lozenge, SectionMessage, Spinner, Stack, Text, Textfield, User,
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

const Tickets = ({ title, tickets }) =>
  tickets.length > 0 && (
    <Stack space="space.050">
      <Text>{title}</Text>
      {tickets.map((t) => (
        <Text key={t.key}>
          <Link href={`/browse/${t.key}`} openNewTab>{t.key}</Link> {t.summary} ({t.areas.join(', ')})
        </Text>
      ))}
    </Stack>
  );

const Warnings = ({ matches }) => {
  const [rated, setRated] = useState({});
  if (!matches || matches.length === 0) return null;
  const rate = async (pastKey, useful) => {
    setRated((r) => ({ ...r, [pastKey]: 'Saving...' }));
    try {
      await invoke('rate', { pastKey, useful });
      setRated((r) => ({ ...r, [pastKey]: useful ? 'Marked useful' : 'Marked not relevant' }));
    } catch {
      setRated((r) => ({ ...r, [pastKey]: 'Could not save that.' }));
    }
  };
  return (
    <SectionMessage appearance="warning" title="Before you start: something like this went wrong">
      <Stack space="space.150">
        {matches.map((m) => (
          <Stack key={m.key} space="space.050">
            <Text>
              <Link href={`/browse/${m.key}`} openNewTab>{m.key}</Link> {m.summary}
            </Text>
            {m.lessons.map((lesson) => (
              <Text key={lesson}>{lesson}</Text>
            ))}
            <Text>Matched on: {m.words.join(', ')}</Text>
            {rated[m.key] ? (
              <Text>{rated[m.key]}</Text>
            ) : (
              <Inline space="space.100">
                <Button appearance="subtle" onClick={() => rate(m.key, true)}>Useful</Button>
                <Button appearance="subtle" onClick={() => rate(m.key, false)}>Not relevant</Button>
              </Inline>
            )}
          </Stack>
        ))}
      </Stack>
    </SectionMessage>
  );
};

const Brief = ({ brief, open }) => {
  const matched = brief?.similar?.length > 0;
  // With close matches shown above, the longer lists for the whole area would only repeat them.
  const incidents = matched ? [] : (brief?.incidents ?? []);
  const causes = matched ? [] : (brief?.causes ?? []);
  if (!brief || incidents.length + causes.length + brief.sentBack.length === 0) return null;
  return (
    <Stack space="space.100">
      <Heading as="h4">{open ? 'Check before approving' : 'Past problems in these areas'}</Heading>
      {brief.sentBack.length > 0 && (
        <Stack space="space.050">
          <Text>Earlier work was sent back because:</Text>
          {brief.sentBack.map((s) => (
            <Text key={s.note}>"{s.note}" ({s.areas.join(', ')})</Text>
          ))}
        </Stack>
      )}
      <Tickets title="Incidents:" tickets={incidents} />
      <Tickets title="Changes that caused problems:" tickets={causes} />
    </Stack>
  );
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
      <Warnings matches={ticket.brief?.similar} />
      <Lozenge appearance={level.appearance}>{level.label}</Lozenge>
      <Text>{NEXT[ticket.state]}</Text>
      <List type="unordered">
        {ticket.reasons.map((reason) => (
          <ListItem key={reason}>
            <Text>{reason}</Text>
          </ListItem>
        ))}
      </List>

      <Brief brief={ticket.brief} open={['waiting', 'outdated', 'changes'].includes(ticket.state)} />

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
