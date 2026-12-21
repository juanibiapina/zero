import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { defaultToastController, homeTasks, type Project, type Task, type WaitingCondition } from '@zero/agent-core';

import {
  createInMemoryTodoData,
  InMemoryTodoDataProvider,
  type InMemoryTodoSeed,
} from '@/testing/in-memory-todo-data';

import WaitingScreen from '../browse/waiting';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn(), dismissTo: jest.fn() } }));
jest.mock('@clerk/expo', () => ({
  useAuth: () => ({ getToken: async () => 'token' }),
  useUser: () => ({ user: null }),
}));

const project = (id: string, title: string, icon: string): Project => ({
  id, title, icon, description: null, state: 'in-play', createdAt: '2026-09-01T00:00:00.000Z',
});
const task = (id: string, text: string, projectId: string, blockers: Task['blockers'] = []): Task => ({
  id, text, showUpDate: null, recurrence: null, recurrenceDate: null, createdAt: '2026-09-01T00:00:00.000Z',
  completedAt: null, parent: { kind: 'project', projectId }, recordingId: null, sortKey: null, blockers,
});
const condition = (id: string, text: string): WaitingCondition => ({
  id, text, resolvedAt: null, createdAt: '2026-09-01T00:00:00.000Z',
});

async function renderScreen(seed: InMemoryTodoSeed) {
  const data = createInMemoryTodoData(seed);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  const screen = await render(
    <QueryClientProvider client={client}>
      <InMemoryTodoDataProvider data={data}>
        <WaitingScreen />
      </InMemoryTodoDataProvider>
    </QueryClientProvider>,
  );
  return { ...screen, data };
}

describe('WaitingScreen', () => {
  beforeEach(() => defaultToastController.dismiss());

  it('lists each condition with the tasks it holds across projects, and Resolve releases them', async () => {
    const screen = await renderScreen({
      projects: [project('own', 'House paperwork', '🏡'), project('ins', 'Insurance', '🛡️')],
      conditions: [condition('gb', 'Grundbuch entered'), condition('idle', 'Key holder is delivered')],
      tasks: [
        task('pay', 'Pay the court bill', 'own', [{ kind: 'waiting', conditionId: 'gb' }]),
        task('send', 'Send Debeka the Grundbuch', 'ins', [{ kind: 'waiting', conditionId: 'gb' }]),
      ],
    });
    await waitFor(() => expect(screen.getByText('Grundbuch entered')).toBeTruthy());
    expect(screen.getByText('Pay the court bill')).toBeTruthy();
    expect(screen.getByText('Send Debeka the Grundbuch')).toBeTruthy();
    expect(screen.getByText('Holds nothing')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Resolve Grundbuch entered'));
    await waitFor(() => expect(screen.queryByText('Grundbuch entered')).toBeNull());
    expect(defaultToastController.getSnapshot()[0]).toMatchObject({
      message: 'Resolved: Grundbuch entered', description: '2 tasks are back on Home',
    });
    expect(homeTasks(screen.data.replica!.snapshot(), '2026-09-02').map((t) => t.id).sort()).toEqual(['pay', 'send']);
  });

  it('says when there is nothing to wait for', async () => {
    const screen = await renderScreen({});
    await waitFor(() => expect(screen.getByText('Nothing to wait for.')).toBeTruthy());
  });
});
