import React from 'react';
import { AreaOfWork, Task, TaskReference } from '../../types';
import { AREA_OF_WORK_LABELS, subTaskProgress } from './tasks-format';

// Shared by the task list and the task side panel

export const PersonChip: React.FC<{
  person: NonNullable<Task['personInCharge']>;
}> = ({ person }) => (
  <span className="tasks-person">
    <span className="tasks-avatar">{person.firstName.charAt(0)}</span>
    {person.firstName} {person.lastName}
  </span>
);

// The ring has the design's size and colours; its arc grows with the share of
// sub-tasks complete (the design draws a fixed arc, which would be wrong data)
const RING_RADIUS = 5;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

// "1/3" and a ring: how many of a task's sub-tasks are complete. Nothing for a
// task without sub-tasks.
export const SubTaskProgress: React.FC<{ subTasks: TaskReference[] }> = ({
  subTasks,
}) => {
  const { done, total } = subTaskProgress(subTasks);
  if (total === 0) return null;
  return (
    <span
      className="tasks-progress"
      role="img"
      aria-label={`${done} of ${total} sub-tasks complete`}
    >
      {done}/{total}
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
        <circle cx="6" cy="6" r={RING_RADIUS} stroke="#CAC3C0" />
        {done > 0 && (
          <circle
            cx="6"
            cy="6"
            r={RING_RADIUS}
            stroke="#AA5E00"
            strokeLinecap="round"
            strokeDasharray={`${(done / total) * RING_LENGTH} ${RING_LENGTH}`}
            // Starts at the top, like the design's arc
            transform="rotate(-90 6 6)"
          />
        )}
      </svg>
    </span>
  );
};

export const AreaOfWorkBadge: React.FC<{ areaOfWork: AreaOfWork }> = ({
  areaOfWork,
}) => (
  <span className={`tasks-badge tasks-badge--${areaOfWork.toLowerCase()}`}>
    {AREA_OF_WORK_LABELS[areaOfWork]}
  </span>
);
