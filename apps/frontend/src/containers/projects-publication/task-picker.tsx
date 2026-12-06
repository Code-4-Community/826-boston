import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TaskReference } from '../../types';
import SearchIcon from '../../assets/icons/search-muted.svg';
import PlusIcon from '../../assets/icons/plus.svg';
import './task-picker.css';

interface Props {
  // Names the search box and the list, e.g. "parent task"
  label: string;
  placeholder: string;
  options: TaskReference[];
  // What a row shows besides its checkbox
  renderOption: (option: TaskReference) => React.ReactNode;
  // Rows get a checkbox and the menu stays open when one is clicked. Without
  // it, clicking a row picks it and closes the menu.
  isChecked?: (option: TaskReference) => boolean;
  onSelect: (option: TaskReference) => void;
  // A row under the list, such as "Create new sub-task"
  footer?: { label: string; onClick: () => void };
  onClose: () => void;
}

/**
 * A search box over a list of tasks. It sits inside the element that also holds
 * what opens it (its parent), so a click on that element is not "outside" and
 * the opener can close it again.
 */
const TaskPicker: React.FC<Props> = ({
  label,
  placeholder,
  options,
  renderOption,
  isChecked,
  onSelect,
  footer,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  // Closes on a click outside, or on Escape
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      const scope = menuRef.current?.parentElement;
      if (!scope?.contains(e.target as Node)) onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const shown = useMemo(() => {
    const wanted = query.trim().toLowerCase();
    return wanted
      ? options.filter((o) => o.name.toLowerCase().includes(wanted))
      : options;
  }, [options, query]);

  return (
    <div className="task-picker__menu" ref={menuRef}>
      <div className="task-picker__search">
        <input
          className="task-picker__input"
          autoFocus
          placeholder={placeholder}
          aria-label={`Search for a ${label}`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <img src={SearchIcon} alt="" />
      </div>

      <ul className="task-picker__list" aria-label={`Choose a ${label}`}>
        {shown.length === 0 && (
          <li className="task-picker__empty">No tasks found</li>
        )}
        {shown.map((option) => (
          <li key={option.id}>
            {isChecked ? (
              <label className="task-picker__option">
                <input
                  type="checkbox"
                  className="task-picker__checkbox"
                  checked={isChecked(option)}
                  onChange={() => onSelect(option)}
                />
                {renderOption(option)}
              </label>
            ) : (
              <button
                type="button"
                className="task-picker__option"
                onClick={() => onSelect(option)}
              >
                {renderOption(option)}
              </button>
            )}
          </li>
        ))}
      </ul>

      {footer && (
        <button
          type="button"
          className="task-picker__footer"
          onClick={footer.onClick}
        >
          {footer.label}
          <img src={PlusIcon} alt="" />
        </button>
      )}
    </div>
  );
};

export default TaskPicker;
