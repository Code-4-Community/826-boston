import { useMemo, useState } from 'react';
import { AreaOfWork, Task, TaskStatus } from '../../types';
import FilterModalHeader from '../archived-publications/filter-modal/FilterModalHeader';
import FilterModalFooter from '../archived-publications/filter-modal/FilterModalFooter';
import TabFilterRow from '../archived-publications/filter-modal/TabFilterRow';
import SearchableFilterSelect from '../archived-publications/filter-modal/SearchableFilterSelect';
import { STATUSES } from './task-statuses';
import { AREA_OF_WORK_LABELS } from './tasks-format';
import CloseIcon from '../../assets/icons/close.svg';
import ChevronDownIcon from '../../assets/icons/chevron-down.svg';
import '../archived-publications/filter-modal/filter-modal.css';

export type TaskSortOption = 'due-asc' | 'due-desc' | 'name-asc' | 'name-desc';

export interface TaskFilters {
  sortBy: TaskSortOption;
  statuses: TaskStatus[];
  areas: AreaOfWork[];
  personIds: number[];
}

export const DEFAULT_TASK_FILTERS: TaskFilters = {
  sortBy: 'due-asc',
  statuses: [],
  areas: [],
  personIds: [],
};

const SORT_OPTIONS: { value: TaskSortOption; displayLabel: string }[] = [
  { value: 'due-asc', displayLabel: 'By Due Date (Earliest First)' },
  { value: 'due-desc', displayLabel: 'By Due Date (Latest First)' },
  { value: 'name-asc', displayLabel: 'By Task Name (A-Z)' },
  { value: 'name-desc', displayLabel: 'By Task Name (Z-A)' },
];

const STATUS_OPTIONS = STATUSES.map(({ value, label }) => ({ value, label }));

const AREA_OPTIONS = Object.values(AreaOfWork).map((area) => ({
  value: area,
  label: AREA_OF_WORK_LABELS[area],
}));

interface Props {
  tasks: Task[];
  initialFilters: TaskFilters;
  onApply: (filters: TaskFilters) => void;
  onClose: () => void;
}

export default function TasksFilterModal({
  tasks,
  initialFilters,
  onApply,
  onClose,
}: Props) {
  const [draft, setDraft] = useState<TaskFilters>(initialFilters);

  const update = <K extends keyof TaskFilters>(
    key: K,
    value: TaskFilters[K],
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  // Only people who have a task can match, so they are the only choices
  const personOptions = useMemo(() => {
    const people = new Map<number, string>();
    tasks.forEach(({ personInCharge }) => {
      if (personInCharge) {
        people.set(
          personInCharge.id,
          `${personInCharge.firstName} ${personInCharge.lastName}`,
        );
      }
    });
    return [...people].map(([value, label]) => ({ value, label }));
  }, [tasks]);

  return (
    <div
      className="filter-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Sort and Filter Results"
    >
      <div
        className="filter-modal filter-modal--results filter-modal--tasks"
        onClick={(e) => e.stopPropagation()}
      >
        <FilterModalHeader
          onClose={onClose}
          title="Sort and Filter Results"
          closeIconSrc={CloseIcon}
        />

        <div className="filter-modal-body">
          <section className="filter-modal-section">
            <h3 className="filter-modal-section-title">Sort</h3>
            <TabFilterRow
              options={SORT_OPTIONS}
              selected={draft.sortBy}
              onChange={(value) =>
                update('sortBy', value ?? DEFAULT_TASK_FILTERS.sortBy)
              }
            />
          </section>

          <section className="filter-modal-section">
            <h3 className="filter-modal-section-title">Filter By Attribute</h3>
            <SearchableFilterSelect
              label="Status"
              options={STATUS_OPTIONS}
              selected={draft.statuses}
              onChange={(values) => update('statuses', values)}
              placeholder="Select a status..."
              searchIconSrc={ChevronDownIcon}
            />
            <SearchableFilterSelect
              label="Area of Work"
              options={AREA_OPTIONS}
              selected={draft.areas}
              onChange={(values) => update('areas', values)}
              placeholder="Select an area of work..."
              searchIconSrc={ChevronDownIcon}
            />
            <SearchableFilterSelect
              label="Person in Charge"
              options={personOptions}
              selected={draft.personIds}
              onChange={(values) => update('personIds', values)}
              placeholder="Select a person..."
              showAvatar
              searchIconSrc={ChevronDownIcon}
            />
          </section>
        </div>

        <FilterModalFooter
          onApply={() => {
            onApply(draft);
            onClose();
          }}
          onClear={() => setDraft(DEFAULT_TASK_FILTERS)}
        />
      </div>
    </div>
  );
}
