import { projectParent } from '@zero/agent-core';
import { useEffect, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert, Pressable, Text as RNText, View } from 'react-native';
import { defaultToastController, type Project, type Task, type WaitingCondition } from '@zero/agent-core';

import {
  createInMemoryTodoData,
  InMemoryTodoDataProvider,
  type InMemoryTodoSeed,
} from '@/testing/in-memory-todo-data';

import ProjectDetailScreen from '../projects/[id]';

let mockCurrentId = '1';
const mockBack = jest.fn();
const mockNavigate = jest.fn<(href: string, options?: unknown) => void>();
const mockPush = jest.fn<(href: string) => void>();
function mockUseFocusEffect(effect: () => void | (() => void)) {
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(effect, [effect]);
}
jest.mock('expo-router', () => ({
  router: { navigate: (href: string, options?: unknown) => mockNavigate(href, options) },
  useFocusEffect: mockUseFocusEffect,
  useLocalSearchParams: () => ({ id: mockCurrentId }),
  useRouter: () => ({ back: mockBack, push: mockPush }),
}));
jest.mock('@clerk/expo', () => ({
  useAuth: () => ({ getToken: async () => 'token' }),
}));

function MockEmojiKeyboard() {
  return <View accessibilityLabel="Manual emoji picker" />;
}
jest.mock('rn-emoji-keyboard', () => ({
  EmojiKeyboard: MockEmojiKeyboard,
}));

function MockView({ children }: { children?: ReactNode }) {
  return <View>{children}</View>;
}
function MockText({ children }: { children?: ReactNode }) {
  return <RNText>{children}</RNText>;
}
function MockButton({ label, onPress }: { label: string; onPress?: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
    <RNText>{label}</RNText>
  </Pressable>;
}
function MockIcon() { return <View />; }
MockIcon.select = () => 'mock-icon';
function MockListItem({ children, onPress }: { children?: ReactNode; onPress?: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress}>{children}</Pressable>;
}
function MockBottomSheet({ isPresented, children }: { isPresented?: boolean; children?: ReactNode }) {
  return isPresented ? <View>{children}</View> : null;
}
jest.mock('@expo/ui', () => ({
  Host: MockView,
  Column: MockView,
  Row: MockView,
  Text: MockText,
  Button: MockButton,
  Icon: MockIcon,
  ListItem: MockListItem,
  BottomSheet: MockBottomSheet,
}));
function MockMenuView({
  actions,
  onPressAction,
  children,
}: {
  actions: { id?: string; title: string }[];
  onPressAction?: (event: { nativeEvent: { event: string } }) => void;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return <View>
    <Pressable onPress={() => setOpen(true)}>{children}</Pressable>
    {open && actions.map((action) => <Pressable
      key={action.id ?? action.title}
      accessibilityRole="button"
      onPress={() => {
        setOpen(false);
        onPressAction?.({ nativeEvent: { event: action.id ?? action.title } });
      }}
    ><RNText>{action.title}</RNText></Pressable>)}
  </View>;
}
jest.mock('@expo/ui/community/menu', () => ({ __esModule: true, MenuView: MockMenuView }));

const project = (id: string, title: string, over: Partial<Project> = {}): Project => ({
  id,
  title,
  icon: '📁',
  description: null,
  state: 'in-play',
  createdAt: '2026-09-01T00:00:00.000Z',
  ...over,
});
const task = (id: string, text: string, over: Partial<Task> = {}): Task => ({
  id,
  text,
  showUpDate: '2026-09-01',
  recurrence: null,
  recurrenceDate: null,
  createdAt: '2026-09-01T00:00:00.000Z',
  completedAt: null,
  parent: projectParent('1'),
  recordingId: null,
  sortKey: null,
  blockers: [],
  ...over,
});
const waiting = (): WaitingCondition => ({
  id: 'wait',
  text: 'the letter comes back',
  resolvedAt: null,
  createdAt: '2026-09-01T00:00:00.000Z',
});

async function renderScreen(seed: InMemoryTodoSeed = {}, guest = false) {
  const data = createInMemoryTodoData({ projects: [project('1', 'Run a 5K')], ...seed });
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
        <ProjectDetailScreen />
      </InMemoryTodoDataProvider>
    </QueryClientProvider>,
  );
  return { ...screen, data };
}

describe('ProjectDetailScreen', () => {
  beforeEach(() => {
    mockCurrentId = '1';
    mockBack.mockReset();
    mockNavigate.mockReset();
    mockPush.mockReset();
    defaultToastController.dismiss();
  });

  it('saves the focused project title before returning to projects', async () => {
    const screen = await renderScreen();
    const input = await waitFor(() => screen.getByLabelText('Project title'));
    await fireEvent.changeText(input, '  Run a marathon  ');
    mockBack.mockImplementationOnce(() => {
      expect(screen.data.replica!.projects.collection.get('1')?.title).toBe('Run a marathon');
    });

    await fireEvent.press(screen.getByLabelText('Back to projects'));

    expect(mockBack).toHaveBeenCalledTimes(1);
    await fireEvent(input, 'blur');
    await waitFor(() => expect(screen.getByDisplayValue('Run a marathon')).toBeTruthy());
  });

  it('restores a blank title when returning to projects', async () => {
    const screen = await renderScreen();
    const input = await waitFor(() => screen.getByLabelText('Project title'));
    await fireEvent.changeText(input, '   ');

    await fireEvent.press(screen.getByLabelText('Back to projects'));

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(screen.data.replica!.projects.collection.get('1')?.title).toBe('Run a 5K');
    expect(screen.getByDisplayValue('Run a 5K')).toBeTruthy();
  });

  it('keeps an untouched title current while editing the description', async () => {
    const screen = await renderScreen();
    const input = await waitFor(() => screen.getByLabelText('Project description'));
    await fireEvent.changeText(input, 'Finish a community race');
    await act(async () => {
      await screen.data.replica!.projects.edit('1', { title: 'Run a marathon' }).when('settled');
    });
    await waitFor(() => expect(screen.getByDisplayValue('Run a marathon')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('Back to projects'));

    expect(screen.data.replica!.projects.collection.get('1')).toMatchObject({
      title: 'Run a marathon', description: 'Finish a community race',
    });
  });

  it('edits the project description through the screen API', async () => {
    const screen = await renderScreen();
    const input = await waitFor(() => screen.getByLabelText('Project description'));
    await fireEvent.changeText(input, 'Finish a community race');
    await fireEvent(input, 'blur');

    await waitFor(() => expect(screen.data.replica!.projects.collection.get('1')?.description)
      .toBe('Finish a community race'));
  });

  it('reads a saved description as text and edits it on tap', async () => {
    const screen = await renderScreen({
      projects: [project('1', 'Run a 5K', { description: 'Finish a community race' })],
    });
    const text = await waitFor(() => screen.getAllByText('Finish a community race')[0]);
    expect(screen.queryByLabelText('Project description')).toBeNull();

    await fireEvent.press(text);
    const input = screen.getByLabelText('Project description');
    expect(screen.getByDisplayValue('Finish a community race')).toBeTruthy();
    await fireEvent.changeText(input, 'Finish a half marathon');
    await fireEvent(input, 'blur');

    await waitFor(() => expect(screen.data.replica!.projects.collection.get('1')?.description)
      .toBe('Finish a half marathon'));
    expect(screen.queryByLabelText('Project description')).toBeNull();
  });

  it('keeps the manual icon picker but hides account-only suggestions for guests', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch');
    const screen = await renderScreen({}, true);
    await waitFor(() => expect(screen.getByLabelText('Change icon')).toBeTruthy());

    fireEvent.press(screen.getByLabelText('Change icon'));

    await waitFor(() => expect(screen.getByLabelText('Manual emoji picker')).toBeTruthy());
    expect(screen.queryByLabelText('Suggested icons')).toBeNull();
    expect(screen.queryByLabelText('Refresh suggested icons')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockRestore();
  });

  it('shows project tasks in manual order', async () => {
    const screen = await renderScreen({
      tasks: [task('b', 'Banana', { sortKey: 'a1' }), task('a', 'Apple', { sortKey: 'a0' })],
    });
    await waitFor(() => expect(screen.getAllByLabelText(/^Edit "/)).toHaveLength(2));
    expect(screen.getAllByLabelText(/^Edit "/).map((row) => row.props.accessibilityLabel)).toEqual([
      'Edit "Apple", scheduled Today',
      'Edit "Banana", scheduled Today',
    ]);
  });

  it('adds a task to the current project', async () => {
    const screen = await renderScreen();
    await waitFor(() => expect(screen.getByLabelText('Project title')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Add'));
    const input = screen.getByPlaceholderText('Add a task');
    await fireEvent.changeText(input, 'buy running shoes');
    await fireEvent(input, 'submitEditing');

    await waitFor(() => expect(screen.getByText('buy running shoes')).toBeTruthy());
    expect([...screen.data.replica!.tasks.collection.values()][0]?.parent).toEqual({ kind: 'project', projectId: '1' });
  });

  it('chains new tasks with Then, each waiting for the one before', async () => {
    const screen = await renderScreen({ tasks: [task('first', 'Get an estimation', { showUpDate: null })] });
    await waitFor(() => expect(screen.getByText('Get an estimation')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Add'));
    await fireEvent.press(screen.getByTestId('quick-add-then'));
    expect(screen.getByText('Then · after “Get an estimation”')).toBeTruthy();
    const input = screen.getByPlaceholderText('Add a task');
    for (const text of ['Decide when', 'Book the painter', 'Paint']) {
      await fireEvent.changeText(input, text);
      await fireEvent(input, 'submitEditing');
      await waitFor(() => expect(screen.getByText(`↪\uFE0E ${text}`)).toBeTruthy());
    }

    const byText = (text: string) => [...screen.data.replica!.tasks.collection.values()].find((t) => t.text === text)!;
    expect(byText('Decide when').blockers).toEqual([{ kind: 'task', taskId: 'first' }]);
    expect(byText('Book the painter').blockers).toEqual([{ kind: 'task', taskId: byText('Decide when').id }]);
    expect(byText('Paint').blockers).toEqual([{ kind: 'task', taskId: byText('Book the painter').id }]);
  });

  it('dims blocked tasks in order, names why, and lists what the project waits on', async () => {
    const screen = await renderScreen({
      projects: [project('1', 'Paperwork'), project('2', 'Insurance', { icon: '🛡️' })],
      conditions: [waiting()],
      tasks: [
        task('a', 'Pay the bill', { sortKey: 'a0', blockers: [{ kind: 'waiting', conditionId: 'wait' }] }),
        task('b', 'File the receipt', { sortKey: 'a1', blockers: [{ kind: 'task', taskId: 'a' }] }),
        task('c', 'Send Debeka the letter', { parent: projectParent('2'), blockers: [{ kind: 'waiting', conditionId: 'wait' }] }),
      ],
    });
    await waitFor(() => expect(screen.getAllByLabelText(/^Edit "/)).toHaveLength(2));
    expect(screen.getAllByLabelText(/^Edit "/).map((row) => row.props.accessibilityLabel)).toEqual([
      'Edit "Pay the bill", blocked, Waiting: the letter comes back',
      'Edit "File the receipt", blocked, After Pay the bill',
    ]);
    expect(screen.getByLabelText('Project status: Waiting · the letter comes back')).toBeTruthy();
    expect(screen.getByText('Also holds 🛡️ Send Debeka the letter')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Resolve condition: the letter comes back'));
    await waitFor(() => expect(screen.getByLabelText('Project status: Active · 1 to do')).toBeTruthy());
    expect(defaultToastController.getSnapshot()[0]).toMatchObject({
      message: 'Resolved: the letter comes back',
      description: '2 tasks are back on Home',
    });
    await act(async () => defaultToastController.getSnapshot()[0]?.action?.onPress());
    await waitFor(() => expect(screen.getByLabelText('Project status: Waiting · the letter comes back')).toBeTruthy());
  });

  it('adds a blocker from the task editor with After the task above', async () => {
    const screen = await renderScreen({
      tasks: [task('a', 'Find the decree', { sortKey: 'a0' }), task('b', 'Send the documents', { sortKey: 'a1' })],
    });
    await waitFor(() => expect(screen.getByText('Send the documents')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Edit "Send the documents", scheduled Today'));
    await fireEvent.press(screen.getByTestId('task-blockers'));
    await fireEvent.press(screen.getByTestId('blocker-above'));

    await waitFor(() => expect(screen.data.replica!.tasks.collection.get('b')?.blockers)
      .toEqual([{ kind: 'task', taskId: 'a' }]));
    expect(screen.getByLabelText('Remove After Find the decree')).toBeTruthy();
    expect(defaultToastController.getSnapshot()[0]?.message).toBe('Off Home until it resolves');

    await fireEvent.changeText(screen.getByLabelText('What it waits for'), 'the court replies');
    await fireEvent.press(screen.getByTestId('blocker-create'));
    await waitFor(() => expect(screen.data.replica!.snapshot().conditions.map((c) => c.text)).toEqual(['the court replies']));
    expect(screen.data.replica!.tasks.collection.get('b')?.blockers).toHaveLength(2);
  });

  it('shows the next step is missing when the project has no open tasks', async () => {
    const screen = await renderScreen();
    await waitFor(() => expect(screen.getByLabelText('Project status: No next step')).toBeTruthy());
    expect(screen.getByText('No next step yet.')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Add a task'));
    expect(screen.getByPlaceholderText('Add a task')).toBeTruthy();
  });

  it('moves the project to backlog from its status sheet', async () => {
    const screen = await renderScreen();
    await waitFor(() => expect(screen.getByLabelText('Project status: No next step')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Project status: No next step'));
    await fireEvent.press(screen.getByText('Move to backlog'));

    await waitFor(() => expect(screen.data.replica!.projects.collection.get('1')?.state).toBe('backlog'));
  });

  it('marks the project done and offers Undo', async () => {
    const screen = await renderScreen();
    await waitFor(() => expect(screen.getByLabelText('Project status: No next step')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Project status: No next step'));
    await fireEvent.press(screen.getByText('Mark done'));

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(screen.data.replica!.projects.collection.get('1')?.state).toBe('done');
    const toast = defaultToastController.getSnapshot()[0];
    expect(toast?.message).toBe('Project completed');
    await act(async () => toast?.action?.onPress());
    await waitFor(() => expect(screen.data.replica!.projects.collection.get('1')?.state).toBe('in-play'));
  });

  it('deletes a project with unblurred title and description drafts without editing it afterward', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const screen = await renderScreen();
    const input = await waitFor(() => screen.getByLabelText('Project description'));
    await fireEvent.changeText(screen.getByLabelText('Project title'), 'Unsaved title');
    await fireEvent.changeText(input, 'Unsaved description');
    await fireEvent.press(screen.getByLabelText('Project settings'));
    await fireEvent.press(screen.getByText('Delete project'));
    const confirm = alert.mock.calls[0]?.[2]?.find((button) => button.text === 'Delete');
    expect(confirm).toBeDefined();
    await act(async () => confirm!.onPress!());
    expect(screen.data.replica!.projects.collection.get('1')).toBeUndefined();
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('This project is no longer here.')).toBeNull();
    expect(screen.getByLabelText('Project title')).toBeTruthy();
    await screen.unmount();
    alert.mockRestore();
  });

  it('offers a way back when the project no longer exists', async () => {
    mockCurrentId = 'missing';
    const screen = await renderScreen();
    await waitFor(() => expect(screen.getByText('This project is no longer here.')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Back to projects'));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
