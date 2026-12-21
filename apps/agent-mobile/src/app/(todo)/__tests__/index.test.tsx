import { localToday, projectParent } from '@zero/agent-core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { defaultToastController, type Project, type Task, type WaitingCondition } from '@zero/agent-core';

import {
  createInMemoryTodoData,
  InMemoryTodoDataProvider,
  type InMemoryTodoSeed,
} from '@/testing/in-memory-todo-data';

import HomeScreen from '../index';

const mockNavigate = jest.fn<(href: string, options?: unknown) => void>();
jest.mock('expo-router', () => ({
  router: { navigate: (href: string, options?: unknown) => mockNavigate(href, options) },
}));
jest.mock('@clerk/expo', () => ({
  useAuth: () => ({ getToken: async () => 'token' }),
  useUser: () => ({ user: null }),
}));

const task = (id: string, text: string, over: Partial<Task> = {}): Task => ({
  id,
  text,
  createdAt: '2026-09-01T00:00:00.000Z',
  completedAt: null,
  showUpDate: null,
  recurrence: null,
  recurrenceDate: null,
  parent: null,
  recordingId: null,
  sortKey: null,
  blockers: [],
  ...over,
});
const project = (id: string, title: string, over: Partial<Project> = {}): Project => ({
  id,
  title,
  icon: '🎓',
  description: null,
  state: 'in-play',
  createdAt: '2026-09-01T00:00:00.000Z',
  ...over,
});
const condition = (id: string, text: string): WaitingCondition => ({
  id, text, resolvedAt: null, createdAt: '2026-09-01T00:00:00.000Z',
});

async function renderScreen(seed: InMemoryTodoSeed = {}, guest = false) {
  const data = createInMemoryTodoData(seed);
  if (guest) {
    data.workspaceStatus = 'guest';
    data.signedIn = false;
    data.connected = false;
  }
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  const screen = await render(
    <QueryClientProvider client={client}>
      <InMemoryTodoDataProvider data={data}>
        <HomeScreen />
      </InMemoryTodoDataProvider>
    </QueryClientProvider>,
  );
  return { ...screen, data };
}

describe('HomeScreen', () => {
  beforeEach(() => {
    mockNavigate.mockReset();
    defaultToastController.dismiss();
  });

  it('shows All done without duplicating the add action', async () => {
    const screen = await renderScreen();
    await waitFor(() => expect(screen.getByText('All done')).toBeTruthy());
    expect(screen.queryByText('No projects yet')).toBeNull();
    expect(screen.getByLabelText('Add')).toBeTruthy();
    expect(screen.getByText('Home')).toBeTruthy();
    expect(screen.getByLabelText('Account')).toBeTruthy();
  });

  it('shows only All done when Home has no tasks, whatever projects exist', async () => {
    const nextOne = project('next-1', 'Finish diploma');
    const waitingOne = project('waiting-1', 'Hear from the landlord');
    const screen = await renderScreen({ projects: [nextOne, waitingOne] });

    await waitFor(() => expect(screen.getByText('All done')).toBeTruthy());
    expect(screen.queryByText('Finish diploma')).toBeNull();
    expect(screen.queryByText('Hear from the landlord')).toBeNull();
    expect(screen.queryByLabelText('View all projects')).toBeNull();
  });

  it('keeps All done out of the normal Home task list', async () => {
    const screen = await renderScreen({ tasks: [task('t', 'mail the letter')] });
    await waitFor(() => expect(screen.getByText('mail the letter')).toBeTruthy());
    expect(screen.queryByText('All done')).toBeNull();
  });

  it('keeps the guest Home header quiet', async () => {
    const screen = await renderScreen({}, true);
    expect(screen.queryByLabelText('Saved on this device')).toBeNull();
    expect(screen.queryByTestId('sync-status-icon-frame')).toBeNull();
    expect(screen.getByLabelText('Account')).toBeTruthy();
  });

  it('keeps a blocked task off Home and brings it back when its condition resolves', async () => {
    const screen = await renderScreen({
      projects: [project('p', 'Divorce')],
      conditions: [condition('w', 'Court sends the papers')],
      tasks: [
        task('free', 'find the decree', { parent: projectParent('p') }),
        task('held', 'post the certificate', { parent: projectParent('p'), showUpDate: '2026-09-01',
          blockers: [{ kind: 'waiting', conditionId: 'w' }] }),
      ],
    });
    await waitFor(() => expect(screen.getByText('find the decree')).toBeTruthy());
    expect(screen.queryByText('post the certificate')).toBeNull();

    await act(async () => { await screen.data.replica!.waits.resolve('w'); });
    await waitFor(() => expect(screen.getByText('post the certificate')).toBeTruthy());
  });

  it('says where a released task went when its blocker is completed', async () => {
    const screen = await renderScreen({
      projects: [project('p', 'Divorce')],
      tasks: [
        task('a', 'find the decree', { parent: projectParent('p'), sortKey: 'a0' }),
        task('b', 'send the documents', { parent: projectParent('p'), sortKey: 'a1', blockers: [{ kind: 'task', taskId: 'a' }] }),
      ],
    });
    await waitFor(() => expect(screen.getByText('find the decree')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Complete "find the decree"'));

    expect(defaultToastController.getSnapshot()[0]?.description).toBe('“send the documents” is now on Home');
    await waitFor(() => expect(screen.getByText('send the documents')).toBeTruthy());
  });

  it('adds a loose task through the screen API', async () => {
    const screen = await renderScreen();
    await fireEvent.press(screen.getByLabelText('Add'));
    const input = screen.getByPlaceholderText('Add a task');
    await fireEvent.changeText(input, 'call the dentist');
    await fireEvent(input, 'submitEditing');

    await waitFor(() => expect(screen.getByText('call the dentist')).toBeTruthy());
    expect([...screen.data.replica!.tasks.collection.values()][0]).toMatchObject({
      text: 'call the dentist',
      parent: null,
    });
  });

  it('asks what a completed task\'s project waits for, then offers only Task and Project from Add', async () => {
    const screen = await renderScreen({
      projects: [project('p', 'Run a 5K')],
      tasks: [
        task('t', 'register for the race', { parent: projectParent('p'), sortKey: 'a0' }),
        task('n', 'buy running shoes', { parent: projectParent('p'), sortKey: 'a1' }),
        task('l', 'stretch', { parent: projectParent('p'), sortKey: 'a2' }),
      ],
    });
    await waitFor(() => expect(screen.getByText('register for the race')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Complete "register for the race"'));

    const toast = defaultToastController.getSnapshot()[0];
    expect(toast?.secondaryAction?.label).toBe('Waiting…');
    await act(async () => toast?.secondaryAction?.onPress());
    expect(await waitFor(() => screen.getByText('What does 🎓 Run a 5K wait for now?'))).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'buy running shoes' }).props.accessibilityState).toEqual({ checked: true });
    expect(screen.getByRole('checkbox', { name: 'stretch' }).props.accessibilityState).toEqual({ checked: false });
    await fireEvent.changeText(screen.getByLabelText('Waiting for'), 'the bib arrives');
    await fireEvent.press(screen.getByLabelText('Save'));

    await waitFor(() => expect(screen.queryByText('buy running shoes')).toBeNull());
    expect(screen.getByText('stretch')).toBeTruthy();
    expect(defaultToastController.getSnapshot()[0]).toMatchObject({
      message: 'Waiting: the bib arrives', description: '1 task off Home until it resolves',
    });

    await fireEvent.press(screen.getByLabelText('Add'));
    expect(screen.getByPlaceholderText('Add a task')).toBeTruthy();
    expect(screen.getByLabelText('Add a project')).toBeTruthy();
    expect(screen.queryByLabelText('Add a waiting condition')).toBeNull();
    expect(screen.queryByLabelText('Add an After project')).toBeNull();
  });

  it('closes an empty quick-add editor when the keyboard starts hiding', async () => {
    const screen = await renderScreen();
    await fireEvent.press(screen.getByLabelText('Add'));
    expect(screen.getByPlaceholderText('Add a task')).toBeTruthy();

    await act(async () => {
      (globalThis as typeof globalThis & {
        __emitKeyboardEvent: (name: string) => void;
      }).__emitKeyboardEvent('keyboardWillHide');
    });

    await waitFor(() =>
      expect(screen.queryByPlaceholderText('Add a task')).toBeNull(),
    );
    expect(screen.getByLabelText('Add')).toBeTruthy();
  });

  it('asks before discarding a quick-add draft when the keyboard starts hiding', async () => {
    const screen = await renderScreen();
    await fireEvent.press(screen.getByLabelText('Add'));
    await fireEvent.changeText(
      screen.getByPlaceholderText('Add a task'),
      'keep this draft',
    );

    await act(async () => {
      (globalThis as typeof globalThis & {
        __emitKeyboardEvent: (name: string) => void;
      }).__emitKeyboardEvent('keyboardWillHide');
    });

    expect(await screen.findByText('Discard changes?')).toBeTruthy();
    expect(screen.getByDisplayValue('keep this draft')).toBeTruthy();
  });

  it('keeps the quick-add draft open while the keyboard hides for the date picker', async () => {
    const screen = await renderScreen();
    await fireEvent.press(screen.getByLabelText('Add'));
    await fireEvent.changeText(screen.getByPlaceholderText('Add a task'), 'call the dentist');
    await fireEvent.press(screen.getByLabelText('No date'));

    await act(async () => {
      (globalThis as typeof globalThis & {
        __emitKeyboardEvent: (name: string) => void;
      }).__emitKeyboardEvent('keyboardWillHide');
    });
    await fireEvent.press(screen.getByTestId('schedule-tomorrow'));

    expect(screen.getByDisplayValue('call the dentist')).toBeTruthy();
    expect(screen.queryByLabelText('No date')).toBeNull();
    expect(screen.queryByText('Discard changes?')).toBeNull();
  });

  it('files a quick-add Task in the Project picked while the keyboard was hidden', async () => {
    const screen = await renderScreen({ projects: [project('p', 'Run a 5K')] });
    await fireEvent.press(screen.getByLabelText('Add'));
    const input = screen.getByPlaceholderText('Add a task');
    await fireEvent.changeText(input, 'buy running shoes');
    await fireEvent.press(screen.getByLabelText('No project'));

    await act(async () => {
      (globalThis as typeof globalThis & {
        __emitKeyboardEvent: (name: string) => void;
      }).__emitKeyboardEvent('keyboardWillHide');
    });
    await fireEvent.press(screen.getByTestId('project-p'));
    expect(screen.queryByText('Discard changes?')).toBeNull();

    await fireEvent(input, 'submitEditing');
    await waitFor(() =>
      expect(
        [...screen.data.replica!.tasks.collection.values()].find((row) => row.text === 'buy running shoes'),
      ).toMatchObject({ parent: { kind: 'project', projectId: 'p' } }),
    );
  });

  it('adds a shopping item from Home without adding a task', async () => {
    const screen = await renderScreen();
    await fireEvent.press(screen.getByLabelText('Add'));
    await fireEvent.press(screen.getByLabelText('Add a shopping list item'));
    const input = screen.getByPlaceholderText('Add to shopping list');
    await fireEvent.changeText(input, 'Milk tomorrow');
    expect(screen.queryByTestId('schedule-highlight', { includeHiddenElements: true })).toBeNull();
    await fireEvent(input, 'submitEditing');

    await waitFor(() => expect(defaultToastController.getSnapshot()[0]?.message).toBe('Added to shopping list'));
    expect(screen.data.replica!.snapshot().shopping.map((item) => item.text)).toEqual(['Milk tomorrow']);
    expect([...screen.data.replica!.tasks.collection.values()]).toEqual([]);
    expect(screen.queryByText('Milk tomorrow')).toBeNull();

    const toast = defaultToastController.getSnapshot()[0];
    expect(toast?.description).toBe('Milk tomorrow');
    await act(async () => toast?.action?.onPress());
    expect(mockNavigate).toHaveBeenCalledWith('/browse/shopping-list', { withAnchor: true });
  });

  it('keeps independent Task and Project drafts when switching creation modes', async () => {
    const screen = await renderScreen();
    await fireEvent.press(screen.getByLabelText('Add'));
    await fireEvent.changeText(screen.getByPlaceholderText('Add a task'), 'Call tomorrow');
    await fireEvent.press(screen.getByLabelText('Add a project'));
    await fireEvent.changeText(screen.getByPlaceholderText('Name an outcome'), 'Read every day');
    expect(screen.queryByTestId('schedule-highlight', { includeHiddenElements: true })).toBeNull();
    await fireEvent.press(screen.getByLabelText('Add a task'));
    expect(screen.getByDisplayValue('Call tomorrow')).toBeTruthy();
    expect(screen.getByTestId('schedule-highlight', { includeHiddenElements: true }).props.children).toBe('tomorrow');
    await fireEvent.press(screen.getByLabelText('Add a project'));
    expect(screen.getByDisplayValue('Read every day')).toBeTruthy();
  });

  it('parses recurring quick-add text into the stored task', async () => {
    const screen = await renderScreen();
    await fireEvent.press(screen.getByLabelText('Add'));
    const input = screen.getByPlaceholderText('Add a task');
    await fireEvent.changeText(input, 'stand up every day');
    expect(screen.getByTestId('schedule-highlight', { includeHiddenElements: true }).props.children)
      .toBe('every day');
    await fireEvent(input, 'submitEditing');

    await waitFor(() => expect(screen.getByText('stand up')).toBeTruthy());
    expect([...screen.data.replica!.tasks.collection.values()][0]?.recurrence?.pattern).toEqual({
      unit: 'day',
      interval: 1,
    });
  });

  it('shows recurrence and the next occurrence, then restores it with Undo', async () => {
    const today = localToday();
    const recurring = { ...task('r', 'Water plants'), showUpDate: today, recurrenceDate: today,
      recurrence: { version: 1 as const, origin: today, anchor: 'scheduled' as const, weekStartsOn: 'MO' as const, pattern: { unit: 'day' as const, interval: 1 } } };
    const screen = await renderScreen({ tasks: [recurring] });
    expect(await screen.findByText('Every day')).toBeTruthy();
    expect(screen.getByLabelText('Edit "Water plants", Every day')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Complete "Water plants"'));
    const toast = defaultToastController.getSnapshot()[0];
    expect(toast.message).toBe('Completed · Next: Tomorrow');
    await act(async () => toast.action!.onPress());
    expect(await screen.findByText('Every day')).toBeTruthy();
    expect(screen.data.replica!.tasks.collection.get('r')).toMatchObject(recurring);
  });

  it('completes and restores a task through Undo', async () => {
    const screen = await renderScreen({ tasks: [task('t', 'mail the letter')] });
    await waitFor(() => expect(screen.getByText('mail the letter')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Complete "mail the letter"'));
    await waitFor(() => expect(screen.queryByText('mail the letter')).toBeNull());

    const toast = defaultToastController.getSnapshot()[0];
    expect(toast?.message).toBe('Completed');
    await act(async () => toast?.action?.onPress());
    await waitFor(() => expect(screen.getByText('mail the letter')).toBeTruthy());
    expect(screen.data.replica!.tasks.collection.get('t')?.completedAt).toBeNull();
  });

  it('edits a task through its detail sheet', async () => {
    const screen = await renderScreen({ tasks: [task('t', 'buy milk')] });
    await waitFor(() => expect(screen.getByText('buy milk')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Edit "buy milk"'));
    const input = screen.getByDisplayValue('buy milk');
    await fireEvent.changeText(input, 'buy oat milk');
    await fireEvent(input, 'submitEditing');

    await waitFor(() => expect(screen.getByText('buy oat milk')).toBeTruthy());
    expect(screen.data.replica!.tasks.collection.get('t')?.text).toBe('buy oat milk');
  });

  it('recognizes a recurrence in an existing task and retains it through completion and Undo', async () => {
    const screen = await renderScreen({ tasks: [task('t', 'Water plants')] });
    await fireEvent.press(await screen.findByLabelText('Edit "Water plants"'));
    const input = screen.getByDisplayValue('Water plants');
    await fireEvent.changeText(input, 'Water plants every day');
    expect(screen.getByTestId('schedule-highlight', { includeHiddenElements: true }).props.children).toBe('every day');
    await fireEvent.press(screen.getByLabelText('Complete task'));
    const toast = defaultToastController.getSnapshot()[0];
    expect(toast.message).toBe('Completed · Next: Tomorrow');
    await act(async () => toast.action!.onPress());
    expect(screen.data.replica!.tasks.collection.get('t')).toMatchObject({ text: 'Water plants', recurrenceDate: localToday(), completedAt: null, recurrence: { pattern: { unit: 'day', interval: 1 } } });
  });

  it('saves a typed date as a one-off postpone of a recurring task', async () => {
    const recurrence = { version: 1 as const, origin: localToday(), anchor: 'scheduled' as const, weekStartsOn: 'MO' as const, pattern: { unit: 'day' as const, interval: 1 } };
    const screen = await renderScreen({ tasks: [task('t', 'Call', { recurrence, recurrenceDate: localToday(), showUpDate: localToday() })] });
    await fireEvent.press(await screen.findByLabelText('Edit "Call", Every day'));
    const input = screen.getByDisplayValue('Call');
    await fireEvent.changeText(input, 'Call tomorrow at 3pm');
    expect(screen.getByTestId('schedule-highlight', { includeHiddenElements: true }).props.children).toBe('tomorrow');
    expect(within(screen.getByTestId('task-schedule')).getByText('Tomorrow')).toBeTruthy();
    await fireEvent(input, 'submitEditing');
    expect(screen.data.replica!.tasks.collection.get('t')).toMatchObject({ text: 'Call at 3pm', recurrence, recurrenceDate: localToday() });
    expect(screen.data.replica!.tasks.collection.get('t')!.showUpDate! > localToday()).toBe(true);
  });

  it('dismisses edit phrases without clearing the existing schedule', async () => {
    const before = task('t', 'Work', { showUpDate: localToday() });
    const screen = await renderScreen({ tasks: [before] });
    await fireEvent.press(await screen.findByLabelText('Edit "Work"'));
    const input = screen.getByDisplayValue('Work');
    await fireEvent.changeText(input, 'Work today tomorrow');
    await fireEvent.press(screen.getByLabelText('Keep schedule words in task title'));
    expect(screen.getByTestId('schedule-highlight', { includeHiddenElements: true }).props.children).toBe('today');
    await fireEvent.press(screen.getByLabelText('Keep schedule words in task title'));
    expect(screen.queryByTestId('schedule-highlight', { includeHiddenElements: true })).toBeNull();
    await fireEvent(input, 'submitEditing');
    expect(screen.data.replica!.tasks.collection.get('t')).toMatchObject({ text: 'Work today tomorrow', showUpDate: before.showUpDate, recurrence: null });
  });

  it('leaves stored schedule words literal when opening and closing an unchanged task', async () => {
    const screen = await renderScreen({ tasks: [task('t', 'Review every day')] });
    await fireEvent.press(await screen.findByLabelText('Edit "Review every day"'));
    expect(screen.queryByTestId('schedule-highlight', { includeHiddenElements: true })).toBeNull();
    await fireEvent(screen.getByDisplayValue('Review every day'), 'submitEditing');
    expect(screen.data.replica!.tasks.collection.get('t')).toMatchObject({ text: 'Review every day', recurrence: null });
  });

  it('moves a postponed Home task out of the visible list', async () => {
    const screen = await renderScreen({ tasks: [task('t', 'buy milk')] });
    await waitFor(() => expect(screen.getByText('buy milk')).toBeTruthy());
    const pan = (globalThis as unknown as {
      __lastPanGesture: {
        __onStart: () => void;
        __onUpdate: (event: { translationX: number }) => void;
        __onEnd: (event: { velocityX: number }) => void;
      };
    }).__lastPanGesture;
    await act(async () => {
      pan.__onStart();
      pan.__onUpdate({ translationX: 160 });
      pan.__onEnd({ velocityX: 0 });
    });

    await waitFor(() => expect(screen.queryByText('buy milk')).toBeNull());
    expect(screen.data.replica!.tasks.collection.get('t')?.showUpDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(defaultToastController.getSnapshot()).toHaveLength(0);
  });
});

describe('HomeScreen project suggestions', () => {
  const fetchMock = jest.fn<typeof fetch>();
  const suggestionCalls = () =>
    fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/tasks/project-suggestion'));

  beforeEach(() => {
    defaultToastController.dismiss();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ projectId: 'bathroom' }), { status: 200 }),
    );
    globalThis.fetch = fetchMock as typeof fetch;
  });

  it('suggests a Project while typing and files the Task there', async () => {
    const screen = await renderScreen({
      projects: [project('bathroom', 'Bathroom renovation', { icon: '🛁' })],
      tasks: [task('t', 'choose tiles', { parent: projectParent('bathroom') })],
    });
    await fireEvent.press(screen.getByLabelText('Add'));
    const input = screen.getByPlaceholderText('Add a task');
    await fireEvent.changeText(input, 'buy grout');
    expect(screen.getByLabelText('Suggesting a project')).toBeTruthy();

    await waitFor(() => expect(screen.getByLabelText('Clear project')).toBeTruthy());
    expect(screen.queryByLabelText('Suggesting a project')).toBeNull();
    const [, init] = suggestionCalls().at(-1)!;
    expect(JSON.parse(String(init?.body))).toMatchObject({
      title: 'buy grout',
      projects: [{ id: 'bathroom', tasks: ['choose tiles'] }],
    });

    await fireEvent(input, 'submitEditing');
    await waitFor(() =>
      expect(
        [...screen.data.replica!.tasks.collection.values()].find((row) => row.text === 'buy grout'),
      ).toMatchObject({ parent: { kind: 'project', projectId: 'bathroom' } }),
    );
  });

  it('clears a suggested Project and files the Task with no Project', async () => {
    const screen = await renderScreen({
      projects: [project('bathroom', 'Bathroom renovation', { icon: '🛁' })],
    });
    await fireEvent.press(screen.getByLabelText('Add'));
    const input = screen.getByPlaceholderText('Add a task');
    await fireEvent.changeText(input, 'buy grout');
    await waitFor(() => expect(screen.getByLabelText('Clear project')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('Clear project'));
    expect(screen.getByLabelText('No project')).toBeTruthy();
    expect(screen.queryByLabelText('Clear project')).toBeNull();

    await fireEvent(input, 'submitEditing');
    await waitFor(() =>
      expect(
        [...screen.data.replica!.tasks.collection.values()].find((row) => row.text === 'buy grout'),
      ).toMatchObject({ parent: null }),
    );
  });

  it('sends no suggestion request for a guest', async () => {
    const screen = await renderScreen(
      { projects: [project('bathroom', 'Bathroom renovation')] },
      true,
    );
    await fireEvent.press(screen.getByLabelText('Add'));
    await fireEvent.changeText(screen.getByPlaceholderText('Add a task'), 'buy grout');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });

    expect(suggestionCalls()).toHaveLength(0);
  });
});
