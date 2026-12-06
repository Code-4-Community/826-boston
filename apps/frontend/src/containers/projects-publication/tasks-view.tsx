import React, { useCallback, useEffect, useRef, useState } from 'react';
import apiClient from '../../api/apiClient';
import { Task, TaskReference, TaskStatus } from '../../types';
import PaperclipIcon from '../../assets/icons/paperclip.svg';
import PlusIcon from '../../assets/icons/plus-muted.svg';
import FilterOutlineIcon from '../../assets/icons/filter-outline.svg';
import ListViewIcon from '../../assets/icons/view-list.svg';
import BoardViewIcon from '../../assets/icons/view-board.svg';
import TimelineViewIcon from '../../assets/icons/view-timeline.svg';
import TaskSidePanel from './task-side-panel';
import TasksFilterModal, {
  DEFAULT_TASK_FILTERS,
  type TaskFilters,
} from './tasks-filter-modal';
import { AreaOfWorkBadge, PersonChip, SubTaskProgress } from './task-chips';
import { STATUSES } from './task-statuses';
import { formatDueBy, formatTimeFrame } from './tasks-format';
import { getToday, isOverdue } from '../../utils/task-dates';
import TasksTimeline from './tasks-timeline';
import './tasks-view.css';

interface Props {
  anthologyId: number;
  // Owner, Manager and admins; everyone else can open tasks but not change them
  canEdit?: boolean;
}

// What the side panel shows: a task, or a new one being filled in. A new one
// can start out under a task, from "Add Task +" on that task, or in a status,
// from the "+" on a board column.
type Panel =
  | { taskId: number }
  | { draft: number; parent: TaskReference | null; status: TaskStatus };

const TasksView: React.FC<Props> = ({ anthologyId, canEdit = false }) => {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'list' | 'board' | 'timeline'>(
    'list',
  );
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<TaskFilters>(DEFAULT_TASK_FILTERS);
  // The task open in the side panel, or a new one being filled in. Each new
  // one gets its own number, so one that is still being created when its panel
  // is closed can't take over a later one.
  const [panel, setPanel] = useState<Panel | null>(null);
  const drafts = useRef(0);
  const [draggingTaskId, setDraggingTaskId] = useState<number | null>(null);
  const [dropStatus, setDropStatus] = useState<TaskStatus | null>(null);
  // A save that failed after its panel was already closed
  const [error, setError] = useState<string | null>(null);

  const open = (next: Panel) => {
    setError(null);
    setPanel(next);
  };

  const openNew = (
    status: TaskStatus = TaskStatus.NOT_STARTED,
    parent: TaskReference | null = null,
  ) => open({ draft: ++drafts.current, parent, status });

  // Each task carries copies of its parent and sub-tasks (id, name, status),
  // so changing a task that is linked to others leaves their copies stale.
  // Reloading the list brings them up to date. Only the latest reload counts,
  // so a slow earlier one can't put older data back, or a deleted task.
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const reloads = useRef(0);
  const reload = () => {
    const mine = ++reloads.current;
    apiClient
      .getTasks(anthologyId)
      .then((data) => {
        if (mine === reloads.current) setTasks(data);
      })
      // The change itself is already shown; the copies catch up on the next load
      .catch(() => undefined);
  };
  const isLinked = (task: Task | undefined) =>
    !!task && (task.parentTask !== null || task.subTasks.length > 0);

  // Replace only: a response that lands late can't bring back a task that has
  // since been deleted
  const replaceTask = (task: Task) =>
    setTasks((current) =>
      current.map((item) => (item.id === task.id ? task : item)),
    );

  // A task was changed, in the panel or by moving it on the board
  const taskSaved = (saved: Task) => {
    const before = tasksRef.current.find((t) => t.id === saved.id);
    replaceTask(saved);
    if (isLinked(before) || isLinked(saved)) reload();
  };

  const moveTask = async (task: Task, status: TaskStatus) => {
    if (!canEdit || task.status === status) return;
    replaceTask({ ...task, status });
    setError(null);
    try {
      taskSaved(await apiClient.updateTask(anthologyId, task.id, { status }));
    } catch {
      replaceTask(task);
      setError("Couldn't move the task. Please try again.");
    }
  };

  // Every view reads from `tasks`, so refetching here updates them together
  const loadTasks = useCallback(() => {
    return apiClient
      .getTasks(anthologyId)
      .then((data) => {
        setTasks(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [anthologyId]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  if (loading) return <div className="tasks-loading">Loading...</div>;

  const today = getToday();
  const draft = panel && 'draft' in panel ? panel.draft : null;
  const draftParent = panel && 'draft' in panel ? panel.parent : null;
  const draftStatus =
    panel && 'draft' in panel ? panel.status : TaskStatus.NOT_STARTED;
  const creating = draft !== null;
  // undefined when the open task is no longer in the list
  const openTask =
    panel && 'taskId' in panel
      ? tasks.find((t) => t.id === panel.taskId)
      : null;
  const { sortBy, statuses, areas, personIds } = filters;
  // Open tasks first, soonest due date first, then completed tasks
  const filteredTasks = tasks.filter(
    (task) =>
      (statuses.length === 0 || statuses.includes(task.status)) &&
      (areas.length === 0 ||
        (task.areaOfWork !== null &&
          task.areaOfWork !== undefined &&
          areas.includes(task.areaOfWork))) &&
      (personIds.length === 0 ||
        (task.personInCharge !== null &&
          personIds.includes(task.personInCharge.id))),
  );
  const sortedTasks = [...filteredTasks].sort((a, b) => {
    if (sortBy === 'name-asc') return a.name.localeCompare(b.name);
    if (sortBy === 'name-desc') return b.name.localeCompare(a.name);
    if (sortBy === 'due-desc') return b.dueBy.localeCompare(a.dueBy);
    return (
      Number(a.status === TaskStatus.COMPLETE) -
        Number(b.status === TaskStatus.COMPLETE) ||
      a.dueBy.localeCompare(b.dueBy)
    );
  });

  return (
    <>
      <div className="tasks-toolbar">
        <button
          type="button"
          className="documents-filter-btn"
          onClick={() => setFilterOpen(true)}
        >
          <img
            className="documents-filter-icon"
            src={FilterOutlineIcon}
            alt=""
          />
          <span>Filters</span>
        </button>

        <div className="tasks-view-toggle">
          <button
            type="button"
            className={`tasks-view-btn${
              viewMode === 'list' ? ' tasks-view-btn--active' : ''
            }`}
            aria-label="List view"
            aria-pressed={viewMode === 'list'}
            onClick={() => setViewMode('list')}
          >
            <img src={ListViewIcon} alt="" />
          </button>
          <button
            type="button"
            className={`tasks-view-btn${
              viewMode === 'board' ? ' tasks-view-btn--active' : ''
            }`}
            aria-label="Board view"
            aria-pressed={viewMode === 'board'}
            onClick={() => setViewMode('board')}
          >
            <img src={BoardViewIcon} alt="" />
          </button>
          <button
            type="button"
            className={`tasks-view-btn${
              viewMode === 'timeline' ? ' tasks-view-btn--active' : ''
            }`}
            aria-label="Timeline view"
            aria-pressed={viewMode === 'timeline'}
            onClick={() => setViewMode('timeline')}
          >
            <img src={TimelineViewIcon} alt="" />
          </button>
        </div>
      </div>

      {filterOpen && (
        <TasksFilterModal
          tasks={tasks}
          initialFilters={filters}
          onApply={setFilters}
          onClose={() => setFilterOpen(false)}
        />
      )}

      {error && (
        <p className="tasks-error" role="alert">
          {error}
        </p>
      )}

      {viewMode === 'timeline' ? (
        <TasksTimeline
          tasks={sortedTasks}
          onTaskClick={(task) => open({ taskId: task.id })}
        />
      ) : viewMode === 'board' ? (
        <div className="tasks-board" aria-label="Task board">
          {STATUSES.map((column) => {
            const columnTasks = sortedTasks.filter(
              (task) => task.status === column.value,
            );
            return (
              <section
                className={`tasks-board-column${
                  dropStatus === column.value
                    ? ' tasks-board-column--drop-target'
                    : ''
                }`}
                key={column.value}
                aria-label={column.label}
                onDragEnter={(event) => {
                  if (!canEdit) return;
                  event.preventDefault();
                  setDropStatus(column.value);
                }}
                onDragOver={(event) => {
                  if (!canEdit) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                }}
                onDragLeave={(event) => {
                  if (
                    event.currentTarget.contains(event.relatedTarget as Node)
                  ) {
                    return;
                  }
                  setDropStatus((current) =>
                    current === column.value ? null : current,
                  );
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (!canEdit) return;
                  const taskId = Number(
                    event.dataTransfer.getData('text/task-id') ||
                      draggingTaskId,
                  );
                  const task = tasks.find((item) => item.id === taskId);
                  if (task) void moveTask(task, column.value);
                  setDraggingTaskId(null);
                  setDropStatus(null);
                }}
              >
                <header className="tasks-board-column-header">
                  <span
                    className={`tasks-board-column-title tasks-board-column-title--${column.modifier}`}
                  >
                    <img src={column.boardIcon} alt="" />
                    {column.label}
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      className="tasks-board-add"
                      aria-label={`Add task to ${column.label}`}
                      onClick={() => openNew(column.value)}
                    >
                      <img src={PlusIcon} alt="" />
                    </button>
                  )}
                </header>
                <div className="tasks-board-cards">
                  {columnTasks.map((task) => {
                    const overdue = isOverdue(task, today);
                    return (
                      <button
                        type="button"
                        key={task.id}
                        className={`tasks-board-card${
                          overdue ? ' tasks-board-card--overdue' : ''
                        }${
                          draggingTaskId === task.id
                            ? ' tasks-board-card--dragging'
                            : ''
                        }`}
                        draggable={canEdit}
                        onDragStart={(event) => {
                          setDraggingTaskId(task.id);
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData(
                            'text/task-id',
                            String(task.id),
                          );
                        }}
                        onDragEnd={() => {
                          setDraggingTaskId(null);
                          setDropStatus(null);
                        }}
                        onClick={() => open({ taskId: task.id })}
                      >
                        <div className="tasks-board-card-body">
                          <div className="tasks-board-card-name">
                            {task.name}
                          </div>
                          <div className="tasks-board-card-footer">
                            {task.personInCharge && (
                              <PersonChip person={task.personInCharge} />
                            )}
                            {task.areaOfWork && (
                              <AreaOfWorkBadge areaOfWork={task.areaOfWork} />
                            )}
                          </div>
                        </div>
                        {task.attachments.length > 0 && (
                          <span className="tasks-board-clip">
                            <img
                              className="tasks-paperclip"
                              src={PaperclipIcon}
                              alt="Has attachments"
                            />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <table className="document-tracker-table tasks-table">
          <thead>
            <tr>
              <th>
                <div className="tasks-task-head">
                  {canEdit && (
                    <button
                      type="button"
                      className="documents-add-btn"
                      aria-label="Add task"
                      onClick={() => openNew()}
                    >
                      +
                    </button>
                  )}
                  Task
                </div>
              </th>
              <th>Area of Work</th>
              <th>Person in Charge</th>
              <th className="tasks-col-right">Time Frame</th>
              <th className="tasks-col-right">Due By</th>
            </tr>
          </thead>
          <tbody>
            {creating && (
              <tr>
                <td colSpan={5}>New Task</td>
              </tr>
            )}
            {sortedTasks.length === 0 && !creating ? (
              <tr>
                <td colSpan={5} className="documents-empty">
                  No tasks yet.
                </td>
              </tr>
            ) : (
              sortedTasks.map((task) => {
                const complete = task.status === TaskStatus.COMPLETE;
                const overdue = isOverdue(task, today);

                return (
                  <tr
                    key={task.id}
                    className={`documents-row${
                      complete ? ' tasks-row--complete' : ''
                    }`}
                    onClick={() => open({ taskId: task.id })}
                  >
                    <td>
                      <div className="tasks-name">
                        <span className="tasks-name-main">
                          <span>{task.name}</span>
                          <SubTaskProgress subTasks={task.subTasks} />
                        </span>
                        {task.attachments.length > 0 && (
                          <img
                            className="tasks-paperclip"
                            src={PaperclipIcon}
                            alt="Has attachments"
                          />
                        )}
                      </div>
                    </td>
                    <td>
                      {task.areaOfWork && (
                        <AreaOfWorkBadge areaOfWork={task.areaOfWork} />
                      )}
                    </td>
                    <td>
                      {task.personInCharge && (
                        <PersonChip person={task.personInCharge} />
                      )}
                    </td>
                    <td className="tasks-col-right">
                      {formatTimeFrame(task.timeFrame)}
                    </td>
                    <td
                      className={`tasks-col-right${
                        overdue ? ' tasks-due--overdue' : ''
                      }`}
                    >
                      {formatDueBy(task.dueBy)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      )}

      {panel && openTask !== undefined && (
        <TaskSidePanel
          key={openTask ? openTask.id : `new-${draft}`}
          anthologyId={anthologyId}
          task={openTask}
          initialStatus={draftStatus}
          canEdit={canEdit}
          tasks={tasks}
          initialParent={draftParent}
          onOpenTask={(taskId) => open({ taskId })}
          onAddSubTask={(parent) => openNew(TaskStatus.NOT_STARTED, parent)}
          onClose={() => setPanel(null)}
          onSaved={taskSaved}
          onCreated={(created) => {
            setTasks((prev) => [...prev, created]);
            // Open it, unless this draft's panel is no longer the open one
            setPanel((prev) =>
              prev && 'draft' in prev && prev.draft === draft
                ? { taskId: created.id }
                : prev,
            );
            // Its parent now lists it as a sub-task
            if (created.parentTask) reload();
          }}
          onDeleted={(taskId) => {
            const deleted = tasksRef.current.find((t) => t.id === taskId);
            setTasks((prev) => prev.filter((t) => t.id !== taskId));
            setPanel(null);
            // Its sub-tasks stay, but no longer belong to it
            if (isLinked(deleted)) reload();
          }}
          onError={setError}
        />
      )}
    </>
  );
};

export default TasksView;
