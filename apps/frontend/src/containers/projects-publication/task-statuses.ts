import { TaskStatus } from '../../types';
import StatusNotStartedIcon from '../../assets/icons/status-not-started.svg';
import StatusInProgressIcon from '../../assets/icons/status-in-progress.svg';
import StatusCompleteIcon from '../../assets/icons/status-complete.svg';
import StatusCompleteBoardIcon from '../../assets/icons/status-complete-kanban.svg';

/**
 * The three statuses, shared by the side panel, the board and the filters.
 * Figma draws Complete in a different green on the board than in the panel, so
 * `boardIcon` is the one the board's column header uses.
 */
export const STATUSES = [
  {
    value: TaskStatus.NOT_STARTED,
    label: 'Not Started',
    icon: StatusNotStartedIcon,
    boardIcon: StatusNotStartedIcon,
    modifier: 'not-started',
  },
  {
    value: TaskStatus.IN_PROGRESS,
    label: 'In Progress',
    icon: StatusInProgressIcon,
    boardIcon: StatusInProgressIcon,
    modifier: 'in-progress',
  },
  {
    value: TaskStatus.COMPLETE,
    label: 'Complete',
    icon: StatusCompleteIcon,
    boardIcon: StatusCompleteBoardIcon,
    modifier: 'complete',
  },
];
