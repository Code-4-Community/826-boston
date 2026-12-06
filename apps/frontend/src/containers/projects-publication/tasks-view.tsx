import React, { useCallback, useEffect, useRef, useState } from 'react';
import apiClient from '../../api/apiClient';
import { Task, TaskReference, TaskStatus } from '../../types';
import PaperclipIcon from '../../assets/icons/paperclip.svg';
import ListViewIcon from '../../assets/icons/view-list.svg';
import BoardViewIcon from '../../assets/icons/view-board.svg';
import TimelineViewIcon from '../../assets/icons/view-timeline.svg';
import TaskSidePanel from './task-side-panel';
import { AreaOfWorkBadge, PersonChip, SubTaskProgress } from './task-chips';
import { formatDueBy, formatTimeFrame } from './tasks-format';
import { getToday, isOverdue } from '../../utils/task-dates';
import TasksTimeline from './tasks-timeline';
import './tasks-view.css';

interface Props {
  anthologyId: number;
  // Owner, Manager and admins; everyone else can open tasks but not change them
  canEdit?: boolean;
}

const TasksView: React.FC<Props> = ({ anthologyId, canEdit = false }) => {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'list' | 'timeline'>('list');
  // The task open in the side panel, or a new one being filled in. Each new
  // one gets its own number, so one that is still being created when its panel
  // is closed can't take over a later one.
  // A new one can start out under a task, from "Add Task +" on that task.
  const [panel, setPanel] = useState<
    { taskId: number } | { draft: number; parent: TaskReference | null } | null
  >(null);
  const drafts = useRef(0);
  // A save that failed after its panel was already closed
  const [error, setError] = useState<string | null>(null);

  const open = (
    next: { taskId: number } | { draft: number; parent: TaskReference | null },
  ) => {
    setError(null);
    setPanel(next);
  };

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

  // Both views read from `tasks`, so refetching here updates them together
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
  const creating = draft !== null;
  // undefined when the open task is no longer in the list
  const openTask =
    panel && 'taskId' in panel
      ? tasks.find((t) => t.id === panel.taskId)
      : null;
  // Open tasks first, soonest due date first, then completed tasks
  const sortedTasks = [...tasks].sort(
    (a, b) =>
      Number(a.status === TaskStatus.COMPLETE) -
        Number(b.status === TaskStatus.COMPLETE) ||
      a.dueBy.localeCompare(b.dueBy),
  );

  return (
    <>
      <div className="tasks-toolbar">
        <button type="button" className="documents-filter-btn">
          <svg
            className="documents-filter-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z" />
          </svg>
          <span>Filters</span>
        </button>

        <div className="tasks-view-toggle">
          <button
            type="button"
            className={`tasks-view-btn${
              view === 'list' ? ' tasks-view-btn--active' : ''
            }`}
            aria-label="List view"
            aria-pressed={view === 'list'}
            onClick={() => setView('list')}
          >
            <img src={ListViewIcon} alt="" />
          </button>
          <button
            type="button"
            className="tasks-view-btn"
            aria-label="Board view"
            disabled
          >
            <img src={BoardViewIcon} alt="" />
          </button>
          <button
            type="button"
            className={`tasks-view-btn${
              view === 'timeline' ? ' tasks-view-btn--active' : ''
            }`}
            aria-label="Timeline view"
            aria-pressed={view === 'timeline'}
            onClick={() => setView('timeline')}
          >
            <img src={TimelineViewIcon} alt="" />
          </button>
        </div>
      </div>

      {error && (
        <p className="tasks-error" role="alert">
          {error}
        </p>
      )}

      {view === 'timeline' ? (
        <TasksTimeline
          tasks={sortedTasks}
          onTaskClick={(task) => open({ taskId: task.id })}
        />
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
                      onClick={() =>
                        open({ draft: ++drafts.current, parent: null })
                      }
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
          canEdit={canEdit}
          tasks={tasks}
          initialParent={draftParent}
          onOpenTask={(taskId) => open({ taskId })}
          onAddSubTask={(parent) => open({ draft: ++drafts.current, parent })}
          onClose={() => setPanel(null)}
          // Replace only: a response that lands late can't bring back a
          // task that has since been deleted
          onSaved={(saved) => {
            const before = tasksRef.current.find((t) => t.id === saved.id);
            setTasks((prev) =>
              prev.map((t) => (t.id === saved.id ? saved : t)),
            );
            if (isLinked(before) || isLinked(saved)) reload();
          }}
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
