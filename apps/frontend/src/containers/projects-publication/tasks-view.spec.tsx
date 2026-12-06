import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TasksView from './tasks-view';
import { permissionsFor } from './permissions';
import { deferred, serverError } from './task-test-helpers';
import apiClient from '../../api/apiClient';
import { AreaOfWork, OmchaiRole, Task, TaskStatus } from '../../types';

vi.mock('../../api/apiClient', () => ({
  default: {
    getTasks: vi.fn(),
    createTask: vi.fn(),
    updateTask: vi.fn(),
    deleteTask: vi.fn(),
    getOmchaiByAnthology: vi.fn(),
  },
}));

const mockApi = apiClient as unknown as Record<
  string,
  ReturnType<typeof vi.fn>
>;

const makeTask = (overrides: Partial<Task>): Task => ({
  id: 1,
  name: 'Task',
  areaOfWork: AreaOfWork.PLANNING,
  status: TaskStatus.NOT_STARTED,
  timeFrame: '2999-01-01',
  dueBy: '2999-01-01',
  personInCharge: { id: 1, firstName: 'Miranda', lastName: 'Burel' },
  attachments: [],
  parentTask: null,
  subTasks: [],
  ...overrides,
});

// Resolves once the tasks have loaded
async function setup(tasks: Task[], canEdit = false) {
  mockApi.getTasks.mockResolvedValue(tasks);
  render(<TasksView anthologyId={5} canEdit={canEdit} />);
  await waitFor(() => expect(screen.getByText('Filters')).toBeTruthy());
}

// Clicks run inside act so what the panel does on opening (it fetches the
// people on the publication) has settled when they return
const openRow = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByText(name));
  });
const openNew = () =>
  act(async () => {
    fireEvent.click(screen.getByLabelText('Add task'));
  });

// Drags a task's card from where it is and drops it on a board column
async function dragToColumn(card: RegExp, column: string, taskId: number) {
  const data = {
    getData: () => String(taskId),
    setData: vi.fn(),
    effectAllowed: 'none',
    dropEffect: 'none',
  };
  const target = screen.getByLabelText(column);
  fireEvent.dragStart(screen.getByRole('button', { name: card }), {
    dataTransfer: data,
  });
  fireEvent.dragOver(target, { dataTransfer: data });
  await act(async () => {
    fireEvent.drop(target, { dataTransfer: data });
  });
}

// Fills in a new task's three required fields, which starts creating it
function fillRequired(name: string) {
  const title = screen.getByLabelText('Task name');
  fireEvent.change(title, { target: { value: name } });
  fireEvent.blur(title);
  fireEvent.click(screen.getByLabelText('Edit time frame'));
  const timeFrame = screen.getByLabelText('Time frame');
  fireEvent.change(timeFrame, { target: { value: '2026-10-05' } });
  fireEvent.blur(timeFrame);
  fireEvent.click(screen.getByLabelText('Edit due by'));
  const dueBy = screen.getByLabelText('Due by');
  fireEvent.change(dueBy, { target: { value: '2026-10-10' } });
  fireEvent.blur(dueBy);
}

describe('TasksView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApi.getOmchaiByAnthology.mockResolvedValue([]);
  });

  it('loads the tasks for the publication', async () => {
    await setup([]);
    expect(mockApi.getTasks).toHaveBeenCalledWith(5);
  });

  it('shows the task details', async () => {
    await setup([
      makeTask({
        name: 'Draft Check-Point',
        areaOfWork: AreaOfWork.CHECKPOINT,
        attachments: [{ id: 1, fileName: 'a.pdf', fileUrl: 'a.pdf' }],
      }),
    ]);

    expect(screen.getByText('Draft Check-Point')).toBeTruthy();
    expect(screen.getByText('Checkpoint')).toBeTruthy();
    expect(screen.getByText('Miranda Burel')).toBeTruthy();
    expect(screen.getByAltText('Has attachments')).toBeTruthy();
  });

  it('shows dates on the day they are stored, not the day before', async () => {
    await setup([makeTask({ timeFrame: '2026-10-05', dueBy: '2026-10-10' })]);

    expect(screen.getByText('Week of 10/05')).toBeTruthy();
    expect(screen.getByText('10/10/2026')).toBeTruthy();
  });

  it('lists open tasks by due date, then completed tasks', async () => {
    await setup([
      makeTask({
        id: 1,
        name: 'Done',
        status: TaskStatus.COMPLETE,
        dueBy: '2998-01-01',
      }),
      makeTask({ id: 2, name: 'Later', dueBy: '2999-06-01' }),
      makeTask({ id: 3, name: 'Sooner', dueBy: '2999-01-01' }),
    ]);

    const names = screen
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.querySelector('td')?.textContent);
    expect(names).toEqual(['Sooner', 'Later', 'Done']);
  });

  it('shows the due date in red only for open tasks past their due date', async () => {
    await setup([
      makeTask({ id: 1, dueBy: '2020-01-01' }),
      makeTask({ id: 2, dueBy: '2020-02-02', status: TaskStatus.COMPLETE }),
      makeTask({ id: 3, dueBy: '2999-03-03' }),
    ]);

    expect(screen.getByText('1/1/2020').className).toContain('overdue');
    expect(screen.getByText('2/2/2020').className).not.toContain('overdue');
    expect(screen.getByText('3/3/2999').className).not.toContain('overdue');
  });

  it('shows an empty state when there are no tasks', async () => {
    await setup([]);
    expect(screen.getByText('No tasks yet.')).toBeTruthy();
  });

  describe('task side panel', () => {
    it('opens with the details of the clicked task and closes with >>', async () => {
      await setup([
        makeTask({ id: 1, name: 'Draft Check-Point' }),
        makeTask({ id: 2, name: 'Drafts reviewed' }),
      ]);
      expect(screen.queryByLabelText('Task details')).toBeNull();

      await openRow('Drafts reviewed');

      expect(screen.getByLabelText('Task details')).toBeTruthy();
      expect(
        (screen.getByLabelText('Task name') as HTMLInputElement).value,
      ).toBe('Drafts reviewed');

      fireEvent.click(screen.getByLabelText('Close task details'));
      expect(screen.queryByLabelText('Task details')).toBeNull();
    });

    it('lets someone without edit rights open a task but not change it', async () => {
      await setup([makeTask({ name: 'Draft Check-Point' })]);

      expect(screen.queryByLabelText('Add task')).toBeNull();

      await openRow('Draft Check-Point');

      expect(screen.getByLabelText('Task details')).toBeTruthy();
      expect(screen.queryByLabelText('Delete task')).toBeNull();
      expect(screen.queryByText('Add Attachment +')).toBeNull();
    });

    it('shows the + only with edit rights, and it opens a new task', async () => {
      await setup([makeTask({ name: 'Draft Check-Point' })], true);

      await openNew();

      expect(screen.getByText('New Task')).toBeTruthy();
      expect(
        (screen.getByLabelText('Task name') as HTMLInputElement).value,
      ).toBe('');
      expect(screen.getByText(/Still needed to create this task/)).toBeTruthy();
    });

    it('adds a created task to the list and keeps its panel open', async () => {
      const created = makeTask({
        id: 9,
        name: 'Cover design',
        timeFrame: '2026-10-05',
        dueBy: '2026-10-10',
      });
      mockApi.createTask.mockResolvedValue(created);
      await setup([], true);

      await openNew();
      fillRequired('Cover design');

      await waitFor(() =>
        expect(screen.getAllByText('Cover design').length).toBeGreaterThan(0),
      );
      // The list row replaced the "New Task" placeholder row
      await waitFor(() => expect(screen.queryByText('New Task')).toBeNull());
      // Once in the list row and once in the panel
      expect(screen.getAllByText('Week of 10/05')).toHaveLength(2);
      expect(
        (screen.getByLabelText('Task name') as HTMLInputElement).value,
      ).toBe('Cover design');
      // Now that the task exists it can be deleted and given attachments
      expect(screen.getByLabelText('Delete task')).toBeTruthy();
    });

    it('updates the list as soon as a task is changed', async () => {
      mockApi.updateTask.mockResolvedValue(
        makeTask({
          id: 1,
          name: 'Draft Check-Point',
          status: TaskStatus.COMPLETE,
        }),
      );
      await setup([makeTask({ id: 1, name: 'Draft Check-Point' })], true);
      const row = () => screen.getByText('Draft Check-Point').closest('tr');
      expect(row()?.className).not.toContain('complete');

      await openRow('Draft Check-Point');
      fireEvent.click(screen.getByRole('button', { name: 'Not Started' }));
      fireEvent.click(screen.getByRole('button', { name: 'Complete' }));

      await waitFor(() => expect(row()?.className).toContain('complete'));
    });

    it('removes a deleted task from the list and closes the panel', async () => {
      mockApi.deleteTask.mockResolvedValue(undefined);
      await setup(
        [
          makeTask({ id: 1, name: 'Draft Check-Point' }),
          makeTask({ id: 2, name: 'Drafts reviewed' }),
        ],
        true,
      );

      await openRow('Draft Check-Point');
      fireEvent.click(screen.getByLabelText('Delete task'));
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

      await waitFor(() =>
        expect(screen.queryByText('Draft Check-Point')).toBeNull(),
      );
      expect(screen.getByText('Drafts reviewed')).toBeTruthy();
      expect(screen.queryByLabelText('Task details')).toBeNull();
      expect(mockApi.deleteTask).toHaveBeenCalledWith(5, 1);
    });

    it('shows a save that fails after its panel was closed, until another task is opened', async () => {
      const save = deferred<Task>();
      mockApi.updateTask.mockReturnValue(save.promise);
      await setup(
        [
          makeTask({ id: 1, name: 'Draft Check-Point' }),
          makeTask({ id: 2, name: 'Drafts reviewed' }),
        ],
        true,
      );
      await openRow('Draft Check-Point');
      const note = screen.getByLabelText('Note');
      fireEvent.change(note, { target: { value: 'A note' } });
      fireEvent.blur(note);
      await act(async () => undefined); // the save is on its way
      fireEvent.click(screen.getByLabelText('Close task details'));
      expect(screen.queryByLabelText('Task details')).toBeNull();

      await act(async () => {
        save.reject(serverError('Task not found'));
      });

      expect((await screen.findByRole('alert')).textContent).toBe(
        'Task not found',
      );

      await openRow('Drafts reviewed');
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('still adds a task whose create finishes after its panel was closed', async () => {
      const create = deferred<Task>();
      mockApi.createTask.mockReturnValue(create.promise);
      await setup([], true);
      await openNew();
      fillRequired('Closed early');
      await act(async () => undefined); // the create is on its way
      fireEvent.click(screen.getByLabelText('Close task details'));

      await act(async () => {
        create.resolve(
          makeTask({
            id: 9,
            name: 'Closed early',
            timeFrame: '2026-10-05',
            dueBy: '2026-10-10',
          }),
        );
      });

      expect(screen.getByText('Closed early')).toBeTruthy();
      // And the panel stays closed rather than reopening on its own
      expect(screen.queryByLabelText('Task details')).toBeNull();
    });

    it('does not let a create that finishes late take over a newer draft', async () => {
      const create = deferred<Task>();
      mockApi.createTask.mockReturnValue(create.promise);
      await setup([], true);
      await openNew();
      fillRequired('First draft');
      await act(async () => undefined);
      fireEvent.click(screen.getByLabelText('Close task details'));
      await openNew(); // a second, empty draft

      await act(async () => {
        create.resolve(
          makeTask({
            id: 9,
            name: 'First draft',
            timeFrame: '2026-10-05',
            dueBy: '2026-10-10',
          }),
        );
      });

      // The first draft is in the list; the open panel is still the empty one
      expect(screen.getAllByText('First draft')).toHaveLength(1);
      expect(
        (screen.getByLabelText('Task name') as HTMLInputElement).value,
      ).toBe('');
      expect(screen.getByText(/Still needed to create this task/)).toBeTruthy();
    });
  });

  it('drags a task between board columns and updates it without a refresh', async () => {
    mockApi.updateTask.mockResolvedValue(
      makeTask({
        id: 1,
        name: 'Draft Check-Point',
        status: TaskStatus.COMPLETE,
      }),
    );
    await setup([makeTask({ id: 1, name: 'Draft Check-Point' })], true);

    fireEvent.click(screen.getByRole('button', { name: 'Board view' }));
    await dragToColumn(/Draft Check-Point/, 'Complete', 1);

    await waitFor(() =>
      expect(mockApi.updateTask).toHaveBeenCalledWith(5, 1, {
        status: TaskStatus.COMPLETE,
      }),
    );
    expect(
      screen
        .getByLabelText('Complete')
        .contains(screen.getByRole('button', { name: /Draft Check-Point/ })),
    ).toBe(true);
  });

  it('only makes board cards draggable for users with edit rights', async () => {
    await setup([makeTask({ id: 1, name: 'Draft Check-Point' })], false);
    fireEvent.click(screen.getByRole('button', { name: 'Board view' }));
    expect(
      screen
        .getByRole('button', { name: /Draft Check-Point/ })
        .getAttribute('draggable'),
    ).toBe('false');
  });

  it('still opens a task after another one was dragged to a different column', async () => {
    mockApi.updateTask.mockResolvedValue(
      makeTask({
        id: 1,
        name: 'Draft Check-Point',
        status: TaskStatus.COMPLETE,
      }),
    );
    await setup(
      [
        makeTask({ id: 1, name: 'Draft Check-Point' }),
        makeTask({ id: 2, name: 'Drafts reviewed' }),
      ],
      true,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Board view' }));

    await dragToColumn(/Draft Check-Point/, 'Complete', 1);
    await openRow('Drafts reviewed');

    expect(screen.getByLabelText('Task details')).toBeTruthy();
  });

  it('fetches the list again when a task that has sub-tasks or a parent is moved', async () => {
    const parent = makeTask({
      id: 1,
      name: 'Plan the book',
      subTasks: [
        { id: 2, name: 'Draft the cover', status: TaskStatus.NOT_STARTED },
      ],
    });
    const child = makeTask({
      id: 2,
      name: 'Draft the cover',
      parentTask: {
        id: 1,
        name: 'Plan the book',
        status: TaskStatus.NOT_STARTED,
      },
    });
    mockApi.updateTask.mockResolvedValue({
      ...child,
      status: TaskStatus.COMPLETE,
    });
    await setup([parent, child], true);
    fireEvent.click(screen.getByRole('button', { name: 'Board view' }));
    expect(mockApi.getTasks).toHaveBeenCalledTimes(1);

    await dragToColumn(/Draft the cover/, 'Complete', 2);

    // The parent keeps a copy of this status, which is now out of date
    await waitFor(() => expect(mockApi.getTasks).toHaveBeenCalledTimes(2));
  });

  it('does not fetch the list again when a task with no links is moved', async () => {
    mockApi.updateTask.mockResolvedValue(
      makeTask({
        id: 1,
        name: 'Draft Check-Point',
        status: TaskStatus.COMPLETE,
      }),
    );
    await setup([makeTask({ id: 1, name: 'Draft Check-Point' })], true);
    fireEvent.click(screen.getByRole('button', { name: 'Board view' }));

    await dragToColumn(/Draft Check-Point/, 'Complete', 1);

    await waitFor(() => expect(mockApi.updateTask).toHaveBeenCalled());
    expect(mockApi.getTasks).toHaveBeenCalledTimes(1);
  });

  it('starts a new task in the status of the column whose + was clicked', async () => {
    mockApi.createTask.mockResolvedValue(
      makeTask({
        id: 9,
        name: 'Cover design',
        status: TaskStatus.IN_PROGRESS,
        timeFrame: '2026-10-05',
        dueBy: '2026-10-10',
      }),
    );
    await setup([makeTask({ id: 1, name: 'Draft Check-Point' })], true);
    fireEvent.click(screen.getByRole('button', { name: 'Board view' }));

    await act(async () => {
      fireEvent.click(screen.getByLabelText('Add task to In Progress'));
    });
    expect(
      within(screen.getByLabelText('Task details')).getByRole('button', {
        name: 'In Progress',
      }),
    ).toBeTruthy();
    fillRequired('Cover design');

    await waitFor(() =>
      expect(mockApi.createTask).toHaveBeenCalledWith(
        5,
        expect.objectContaining({
          name: 'Cover design',
          status: TaskStatus.IN_PROGRESS,
        }),
      ),
    );
    await waitFor(() =>
      expect(
        screen
          .getByLabelText('In Progress')
          .contains(screen.getByRole('button', { name: /Cover design/ })),
      ).toBe(true),
    );
  });

  it('switches between the list, the board and the timeline', async () => {
    await setup([
      makeTask({
        name: 'Draft review',
        timeFrame: '2026-10-05',
        dueBy: '2026-10-10',
      }),
    ]);

    fireEvent.click(screen.getByLabelText('Board view'));
    expect(screen.getByLabelText('Task board')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();

    fireEvent.click(screen.getByLabelText('Timeline view'));
    expect(screen.queryByLabelText('Task board')).toBeNull();
    expect(screen.getByRole('button', { name: 'Draft review' })).toBeTruthy();

    fireEvent.click(screen.getByLabelText('List view'));
    expect(screen.getByRole('table')).toBeTruthy();
  });

  describe('sort and filter', () => {
    const openFilters = () => fireEvent.click(screen.getByText('Filters'));
    // The lists are searchable; focusing the box opens its options
    const pick = (label: string, option: string) => {
      fireEvent.focus(screen.getByLabelText(label));
      fireEvent.click(screen.getByRole('button', { name: option }));
    };
    const save = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Save and Apply' }));
    const rowNames = () =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map((row) => row.querySelector('td')?.textContent);
    const bob = { id: 2, firstName: 'Bob', lastName: 'Smith' };
    const tasks = () => [
      makeTask({ id: 1, name: 'Plan', areaOfWork: AreaOfWork.PLANNING }),
      makeTask({
        id: 2,
        name: 'Code',
        areaOfWork: AreaOfWork.PROGRAMMING,
        status: TaskStatus.COMPLETE,
      }),
      makeTask({
        id: 3,
        name: 'Ship',
        areaOfWork: AreaOfWork.PRODUCTION,
        personInCharge: bob,
      }),
    ];

    it('filters by status, area of work and person, once saved', async () => {
      await setup(tasks());

      openFilters();
      pick('Status', 'Complete');
      expect(rowNames()).toEqual(['Plan', 'Ship', 'Code']);
      save();
      expect(rowNames()).toEqual(['Code']);

      openFilters();
      pick('Area of Work', 'Planning');
      save();
      expect(rowNames()).toEqual(['No tasks yet.']);

      openFilters();
      fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
      pick('Person in Charge', 'Bob Smith');
      save();
      expect(rowNames()).toEqual(['Ship']);
    });

    it('only offers people who have a task', async () => {
      await setup(tasks());

      openFilters();
      fireEvent.focus(screen.getByLabelText('Person in Charge'));

      expect(
        [...document.querySelectorAll('.filter-select-option')].map((option) =>
          option.textContent?.trim(),
        ),
      ).toEqual(['Miranda Burel', 'Bob Smith']);
    });

    it('sorts by name and shows the sort that is applied', async () => {
      await setup(tasks());

      openFilters();
      const dueFirst = screen.getByRole('button', {
        name: 'By Due Date (Earliest First)',
      });
      expect(dueFirst.getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(
        screen.getByRole('button', { name: 'By Task Name (Z-A)' }),
      );
      save();
      expect(rowNames()).toEqual(['Ship', 'Plan', 'Code']);

      openFilters();
      expect(
        screen
          .getByRole('button', { name: 'By Task Name (Z-A)' })
          .getAttribute('aria-pressed'),
      ).toBe('true');
    });

    it('keeps the list as it was when the modal is closed without saving', async () => {
      await setup(tasks());

      openFilters();
      pick('Status', 'Complete');
      fireEvent.click(screen.getByLabelText('Close filter modal'));

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(rowNames()).toEqual(['Plan', 'Ship', 'Code']);
    });

    it('applies to the board and the timeline as well as the list', async () => {
      await setup([
        makeTask({
          id: 1,
          name: 'Plan',
          timeFrame: '2026-10-05',
          dueBy: '2026-10-10',
        }),
        makeTask({
          id: 2,
          name: 'Code',
          status: TaskStatus.COMPLETE,
          timeFrame: '2026-10-06',
          dueBy: '2026-10-12',
        }),
      ]);

      openFilters();
      pick('Status', 'Complete');
      save();

      fireEvent.click(screen.getByLabelText('Board view'));
      expect(screen.queryByRole('button', { name: /^Plan\b/ })).toBeNull();
      expect(screen.getByRole('button', { name: /^Code\b/ })).toBeTruthy();

      fireEvent.click(screen.getByLabelText('Timeline view'));
      expect(screen.queryByRole('button', { name: 'Plan' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Code' })).toBeTruthy();
    });
  });

  it('rolls a dragged task back if the status update fails', async () => {
    mockApi.updateTask.mockRejectedValue(serverError('Update failed'));
    await setup([makeTask({ id: 1, name: 'Draft Check-Point' })], true);

    fireEvent.click(screen.getByRole('button', { name: 'Board view' }));

    await dragToColumn(/Draft Check-Point/, 'Complete', 1);

    expect((await screen.findByRole('alert')).textContent).toContain(
      "Couldn't move the task",
    );
    expect(
      screen
        .getByLabelText('Not Started')
        .contains(screen.getByRole('button', { name: /Draft Check-Point/ })),
    ).toBe(true);
  });

  it.each([
    [OmchaiRole.OWNER, true],
    [OmchaiRole.MANAGER, true],
    [OmchaiRole.HELPER, false],
    [OmchaiRole.APPROVER, false],
    [OmchaiRole.CONSULTED, false],
    [OmchaiRole.INFORMED, false],
  ])('%s: the + is shown only to an Owner or Manager', async (role, shown) => {
    await setup([makeTask({})], permissionsFor(role, false).canEditTasks);
    expect(screen.queryByLabelText('Add task') !== null).toBe(shown);
  });

  it('switches between the list and the timeline', async () => {
    await setup([
      makeTask({
        name: 'Draft review',
        timeFrame: '2026-10-05',
        dueBy: '2026-10-10',
      }),
    ]);
    const timelineButton = screen.getByLabelText('Timeline view');
    const listButton = screen.getByLabelText('List view');
    expect(listButton.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('table')).toBeTruthy();

    fireEvent.click(timelineButton);
    expect(timelineButton.getAttribute('aria-pressed')).toBe('true');
    expect(listButton.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('button', { name: 'Draft review' })).toBeTruthy();

    fireEvent.click(listButton);
    expect(screen.getByRole('table')).toBeTruthy();
  });

  it('shows the same tasks on the timeline', async () => {
    await setup([
      makeTask({
        id: 1,
        name: 'First',
        timeFrame: '2026-10-05',
        dueBy: '2026-10-10',
      }),
      makeTask({
        id: 2,
        name: 'Second',
        timeFrame: '2026-10-06',
        dueBy: '2026-10-12',
      }),
    ]);

    fireEvent.click(screen.getByLabelText('Timeline view'));
    expect(screen.getByRole('button', { name: 'First' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Second' })).toBeTruthy();
  });

  it('opens the side panel when a task is clicked on the timeline', async () => {
    await setup([
      makeTask({
        id: 1,
        name: 'First',
        timeFrame: '2026-10-05',
        dueBy: '2026-10-10',
      }),
      makeTask({
        id: 2,
        name: 'Second',
        timeFrame: '2026-10-06',
        dueBy: '2026-10-12',
      }),
    ]);
    fireEvent.click(screen.getByLabelText('Timeline view'));
    expect(screen.queryByLabelText('Task details')).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Second' }));
    });

    expect(screen.getByLabelText('Task details')).toBeTruthy();
    expect((screen.getByLabelText('Task name') as HTMLInputElement).value).toBe(
      'Second',
    );

    fireEvent.click(screen.getByLabelText('Close task details'));
    expect(screen.queryByLabelText('Task details')).toBeNull();
  });

  it('closes the side panel when the page outside it is clicked', async () => {
    await setup([makeTask({ name: 'First' })]);
    await openRow('First');
    expect(screen.getByLabelText('Task details')).toBeTruthy();

    const outside = screen.getByText('Filters');
    await act(async () => {
      fireEvent.mouseDown(outside);
      fireEvent.click(outside);
    });

    expect(screen.queryByLabelText('Task details')).toBeNull();
  });

  it('switches the side panel to another task clicked on the timeline', async () => {
    await setup([
      makeTask({
        id: 1,
        name: 'First',
        timeFrame: '2026-10-05',
        dueBy: '2026-10-10',
      }),
      makeTask({
        id: 2,
        name: 'Second',
        timeFrame: '2026-10-06',
        dueBy: '2026-10-12',
      }),
    ]);
    fireEvent.click(screen.getByLabelText('Timeline view'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'First' }));
    });
    expect((screen.getByLabelText('Task name') as HTMLInputElement).value).toBe(
      'First',
    );

    const second = screen.getByRole('button', { name: 'Second' });
    await act(async () => {
      fireEvent.mouseDown(second);
      fireEvent.click(second);
    });

    // Closed by the outside click, then opened by the bar's own click
    expect((screen.getByLabelText('Task name') as HTMLInputElement).value).toBe(
      'Second',
    );
  });
});

describe('TasksView sub-tasks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApi.getOmchaiByAnthology.mockResolvedValue([]);
  });

  const authorApproval = {
    id: 1,
    name: 'Author Approval',
    status: TaskStatus.IN_PROGRESS,
  };
  const subTaskRefs = (sendFormsStatus = TaskStatus.NOT_STARTED) => [
    { id: 2, name: 'Send forms', status: sendFormsStatus },
    { id: 3, name: 'Collect forms', status: TaskStatus.COMPLETE },
  ];
  // A task with two sub-tasks, and one task that is not linked to any
  const linkedTasks = (sendFormsStatus = TaskStatus.NOT_STARTED) => [
    makeTask({
      ...authorApproval,
      subTasks: subTaskRefs(sendFormsStatus),
    }),
    makeTask({
      id: 2,
      name: 'Send forms',
      status: sendFormsStatus,
      parentTask: authorApproval,
    }),
    makeTask({
      id: 3,
      name: 'Collect forms',
      status: TaskStatus.COMPLETE,
      parentTask: authorApproval,
    }),
    makeTask({ id: 4, name: 'Unrelated' }),
  ];
  const nameInput = () =>
    (screen.getByLabelText('Task name') as HTMLInputElement).value;
  const rename = (value: string) => {
    const title = screen.getByLabelText('Task name');
    fireEvent.change(title, { target: { value } });
    fireEvent.blur(title);
  };
  const flush = () => act(async () => undefined);

  it('opens a sub-task from the Sub-tasks tab', async () => {
    await setup(linkedTasks());

    await openRow('Author Approval');
    expect(nameInput()).toBe('Author Approval');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send forms' }));
    });

    expect(nameInput()).toBe('Send forms');
  });

  it('opens the task a sub-task belongs to from its Parent row', async () => {
    await setup(linkedTasks());

    await openRow('Collect forms');
    expect(nameInput()).toBe('Collect forms');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Author Approval' }));
    });

    expect(nameInput()).toBe('Author Approval');
  });

  it('starts a new task under the open task from Add Task + > Create new sub-task, and lists it as its sub-task', async () => {
    const created = makeTask({
      id: 5,
      name: 'Chase authors',
      parentTask: authorApproval,
    });
    mockApi.createTask.mockResolvedValue(created);
    // What the server returns once the task exists: its task lists it
    const reloaded = linkedTasks().map((t) =>
      t.id === 1
        ? {
            ...t,
            subTasks: [
              ...t.subTasks,
              { id: 5, name: 'Chase authors', status: TaskStatus.NOT_STARTED },
            ],
          }
        : t,
    );
    mockApi.getTasks
      .mockResolvedValueOnce(linkedTasks())
      .mockResolvedValue([...reloaded, created]);
    render(<TasksView anthologyId={5} canEdit />);
    await waitFor(() => expect(screen.getByText('Filters')).toBeTruthy());

    await openRow('Author Approval');
    fireEvent.click(screen.getByText('Add Task +'));
    await act(async () => {
      fireEvent.click(screen.getByText('Create new sub-task'));
    });

    // A new, empty task whose Parent row already names the one it is under
    expect(nameInput()).toBe('');
    expect(
      within(screen.getByLabelText('Task details')).getByText(
        'Author Approval',
      ),
    ).toBeTruthy();
    fillRequired('Chase authors');

    await waitFor(() =>
      expect(mockApi.createTask).toHaveBeenCalledWith(
        5,
        expect.objectContaining({ parentTaskId: 1 }),
      ),
    );
    // It opens, and the task it is under now lists it
    await waitFor(() => expect(nameInput()).toBe('Chase authors'));
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Author Approval' }));
    });
    expect(
      screen.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual(['Send forms', 'Collect forms', 'Chase authors']);
  });

  it('shows the change on the other task after a linked task is saved', async () => {
    mockApi.updateTask.mockResolvedValue(
      makeTask({
        id: 2,
        name: 'Send forms',
        status: TaskStatus.COMPLETE,
        parentTask: authorApproval,
      }),
    );
    // The server's view afterwards: the task it belongs to lists it as complete
    mockApi.getTasks
      .mockResolvedValueOnce(linkedTasks())
      .mockResolvedValue(linkedTasks(TaskStatus.COMPLETE));
    render(<TasksView anthologyId={5} canEdit />);
    await waitFor(() => expect(screen.getByText('Filters')).toBeTruthy());

    await openRow('Send forms');
    fireEvent.click(screen.getByRole('button', { name: 'Not Started' }));
    fireEvent.click(screen.getByRole('button', { name: 'Complete' }));
    await waitFor(() => expect(mockApi.getTasks).toHaveBeenCalledTimes(2));
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Author Approval' }));
    });

    expect(
      screen
        .getAllByRole('listitem')
        .map((item) => item.querySelector('img')?.getAttribute('src')),
    ).toEqual([
      expect.stringContaining('status-complete'),
      expect.stringContaining('status-complete'),
    ]);
  });

  it('does not reload the list when a task with no links is saved', async () => {
    mockApi.updateTask.mockResolvedValue(
      makeTask({ id: 4, name: 'Unrelated', status: TaskStatus.COMPLETE }),
    );
    await setup(linkedTasks(), true);

    await openRow('Unrelated');
    fireEvent.click(screen.getByRole('button', { name: 'Not Started' }));
    fireEvent.click(screen.getByRole('button', { name: 'Complete' }));
    await waitFor(() =>
      expect(screen.getByText('Unrelated').closest('tr')?.className).toContain(
        'complete',
      ),
    );
    await flush();

    expect(mockApi.getTasks).toHaveBeenCalledTimes(1);
  });

  it('shows its sub-tasks as no longer belonging to a deleted task', async () => {
    mockApi.deleteTask.mockResolvedValue(undefined);
    const afterDelete = linkedTasks()
      .filter((t) => t.id !== 1)
      .map((t) => ({ ...t, parentTask: null }));
    mockApi.getTasks
      .mockResolvedValueOnce(linkedTasks())
      .mockResolvedValue(afterDelete);
    render(<TasksView anthologyId={5} canEdit />);
    await waitFor(() => expect(screen.getByText('Filters')).toBeTruthy());

    await openRow('Author Approval');
    fireEvent.click(screen.getByLabelText('Delete task'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mockApi.getTasks).toHaveBeenCalledTimes(2));
    await flush();
    expect(screen.queryByText('Author Approval')).toBeNull();

    await openRow('Send forms');

    expect(screen.getByText('Add a parent task.')).toBeTruthy();
  });

  it('shows how many sub-tasks are complete beside the name of a task that has some', async () => {
    await setup(linkedTasks());

    const row = (name: string) =>
      screen.getByText(name).closest('tr') as HTMLElement;
    // Author Approval has two sub-tasks, one of them complete
    expect(
      within(row('Author Approval')).getByRole('img', {
        name: '1 of 2 sub-tasks complete',
      }).textContent,
    ).toBe('1/2');
    // The sub-tasks and the unlinked task have none of their own
    for (const name of ['Send forms', 'Collect forms', 'Unrelated']) {
      expect(
        within(row(name)).queryByRole('img', { name: /sub-tasks complete/ }),
      ).toBeNull();
    }
  });

  it('puts an existing task under the open one from Add Task +, and lists it as its sub-task', async () => {
    const moved = makeTask({
      id: 4,
      name: 'Unrelated',
      parentTask: authorApproval,
    });
    mockApi.updateTask.mockResolvedValue(moved);
    // What the server returns afterwards: the open task lists it too
    const reloaded = linkedTasks().map((t) =>
      t.id === 1
        ? {
            ...t,
            subTasks: [
              ...t.subTasks,
              { id: 4, name: 'Unrelated', status: TaskStatus.NOT_STARTED },
            ],
          }
        : t.id === 4
        ? moved
        : t,
    );
    mockApi.getTasks
      .mockResolvedValueOnce(linkedTasks())
      .mockResolvedValue(reloaded);
    render(<TasksView anthologyId={5} canEdit />);
    await waitFor(() => expect(screen.getByText('Filters')).toBeTruthy());

    await openRow('Author Approval');
    fireEvent.click(screen.getByText('Add Task +'));
    await act(async () => {
      fireEvent.click(screen.getByRole('checkbox', { name: /Unrelated/ }));
    });

    expect(mockApi.updateTask).toHaveBeenCalledWith(5, 4, {
      parentTaskId: 1,
    });
    await waitFor(() => expect(mockApi.getTasks).toHaveBeenCalledTimes(2));
    await flush();
    // Ticked in the list, and listed below once it is closed
    expect(
      (screen.getByRole('checkbox', { name: /Unrelated/ }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(
      screen.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual(['Send forms', 'Collect forms', 'Unrelated']);
  });

  it('keeps the latest reload when an earlier one finishes after it', async () => {
    mockApi.updateTask.mockImplementation(
      async (_anthologyId: number, taskId: number, body: object) => ({
        ...linkedTasks().find((t) => t.id === taskId),
        ...body,
      }),
    );
    const named = (name: string) =>
      linkedTasks().map((t) => (t.id === 2 ? { ...t, name } : t));
    const first = deferred<Task[]>();
    const second = deferred<Task[]>();
    mockApi.getTasks
      .mockResolvedValueOnce(linkedTasks())
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    render(<TasksView anthologyId={5} canEdit />);
    await waitFor(() => expect(screen.getByText('Filters')).toBeTruthy());

    await openRow('Send forms');
    rename('Send forms A');
    await waitFor(() => expect(mockApi.getTasks).toHaveBeenCalledTimes(2));
    rename('Send forms B');
    await waitFor(() => expect(mockApi.getTasks).toHaveBeenCalledTimes(3));
    // The later reload answers first, then the earlier one with older data
    await act(async () => second.resolve(named('Send forms B')));
    await act(async () => first.resolve(named('Send forms A')));

    expect(screen.getByText('Send forms B', { selector: 'span' })).toBeTruthy();
    expect(screen.queryByText('Send forms A', { selector: 'span' })).toBeNull();
  });
});
