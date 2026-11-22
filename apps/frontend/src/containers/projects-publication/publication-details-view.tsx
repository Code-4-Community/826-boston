import React, { useEffect, useMemo, useRef, useState } from 'react';
import apiClient from '../../api/apiClient';
import Role from '../../api/dtos/role';
import { Anthology, OmchaiRole } from '../../types';
import { GENRES, THEMES } from '../create-publication-modal/constants';
import { PROGRAM_OPTIONS } from '../archived-publications/filter-modal/constants';
import DatePickerField from '../archived-publications/filter-modal/DatePickerField';
import EditableCell from './editable-cell';
import SearchSelectIcon from '../../assets/icons/search-select.svg';
import CloseIcon from '../../assets/icons/close-tag.svg';
import InfoCircleIcon from '../../assets/icons/info-circle.svg';
import TooltipArrowIcon from '../../assets/icons/tooltip-arrow.svg';
import './production-info-view.css';

const PUB_LEVELS = [
  ['Zine', 'Zine'],
  ['Chapbook', 'Chapbook'],
  ['PerfectBound', 'Perfect Bound'],
  ['Signature', 'Signature'],
] as const;

const STATUSES = [
  ['Not Started', 'Not Started'],
  ['Drafting', 'Drafting'],
  ['Awaiting Review', 'Awaiting Review'],
  ['Can Be Shared', 'Can be Shared'],
  ['Archived', 'Archived'],
] as const;

// List fields can arrive as a comma-separated string (e.g. a simple-array
// column that hasn't been migrated to text[]), a lone value, or null
function toList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

interface Props {
  anthology: Anthology;
  anthologyId: number;
  currentUser?: { id: number; role: Role | string };
  onChange: (anthology: Anthology) => void;
}

const PublicationDetailsView: React.FC<Props> = ({
  anthology,
  anthologyId,
  currentUser,
  onChange,
}) => {
  const [values, setValues] = useState(anthology);
  const [editable, setEditable] = useState(false);
  const [savingField, setSavingField] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  // True while the menu plays its fade-out, before it unmounts
  const [statusClosing, setStatusClosing] = useState(false);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const openStatusMenu = () => {
    clearTimeout(timers.current.statusMenu);
    setStatusClosing(false);
    setStatusOpen(true);
  };

  // Matches the 150ms fade-out in project-publication-view.css
  const closeStatusMenu = () => {
    setStatusClosing(true);
    clearTimeout(timers.current.statusMenu);
    timers.current.statusMenu = setTimeout(() => {
      setStatusOpen(false);
      setStatusClosing(false);
    }, 150);
  };

  useEffect(() => {
    setValues(anthology);
  }, [anthology]);

  useEffect(() => {
    const isAdmin = String(currentUser?.role ?? '').toLowerCase() === 'admin';
    setEditable(isAdmin);
    if (isAdmin) return;
    // The endpoint 404s when a publication has no assignments yet
    apiClient
      .getOmchaiByAnthology(anthologyId)
      .then((entries) => {
        // The endpoint loads the assignment's user rather than a userId
        const assignment = entries.find(
          (entry) => entry.user?.id === currentUser?.id,
        );
        setEditable(
          assignment?.role === OmchaiRole.OWNER ||
            assignment?.role === OmchaiRole.MANAGER,
        );
      })
      .catch(() => setEditable(false));
  }, [anthologyId, currentUser]);

  useEffect(
    () => () => {
      Object.values(timers.current).forEach(clearTimeout);
    },
    [],
  );

  const persist = async (body: Record<string, unknown>) => {
    const updated = await apiClient.updateAnthology(anthologyId, body);
    setValues((prev) => ({ ...prev, ...updated }));
    onChange(updated);
  };

  const save = async (
    field: string,
    body: Record<string, unknown>,
  ): Promise<boolean> => {
    setSavingField(field);
    setSaveError(null);
    try {
      await persist(body);
      return true;
    } catch (error: unknown) {
      const data = (
        error as {
          response?: { data?: { message?: unknown; missingFields?: string[] } };
        }
      ).response?.data;
      const message =
        typeof data?.message === 'string'
          ? data.message
          : 'Save failed. Please try again.';
      setSaveError(
        data?.missingFields?.length
          ? `${message}: ${data.missingFields.join(', ')}`
          : message,
      );
      return false;
    } finally {
      setSavingField(null);
    }
  };

  const changeText = (field: string, value: string) => {
    const next = { ...values, [field]: value } as Anthology;
    setValues(next);
    clearTimeout(timers.current[field]);
    timers.current[field] = setTimeout(
      () => save(field, { [field]: value }),
      1000,
    );
  };

  const saveImmediately = async (field: string, value: unknown) => {
    const previous = (values as unknown as Record<string, unknown>)[field];
    setValues((prev) => ({ ...prev, [field]: value } as Anthology));
    const saved = await save(field, { [field]: value });
    // Roll back so a rejected change (e.g. blocked status) isn't left showing
    if (!saved) {
      setValues((prev) => ({ ...prev, [field]: previous } as Anthology));
    }
  };

  const currentStatus =
    STATUSES.find(([value]) => value === values.status)?.[1] ?? values.status;

  const genres = useMemo(() => toList(values.genres), [values.genres]);
  const themes = useMemo(() => toList(values.themes), [values.themes]);
  const programs = useMemo(() => toList(values.programs), [values.programs]);

  const dateValue = useMemo(() => {
    const value = values.publishedDate;
    return value ? String(value).slice(0, 10) : '';
  }, [values.publishedDate]);

  return (
    <div className="publication-details">
      <div className="publication-details__main">
        <div className="publication-details__cover">
          {values.photo_url || values.photoUrl ? (
            <img
              src={values.photo_url || values.photoUrl}
              alt="Publication cover"
            />
          ) : (
            <div
              className="publication-details__cover-placeholder"
              aria-hidden="true"
            >
              <svg
                viewBox="0 0 24 24"
                width="32"
                height="32"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 16V4" />
                <path d="m7.5 8.5 4.5-4.5 4.5 4.5" />
                <path d="M4 14v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5" />
              </svg>
            </div>
          )}
        </div>

        <div className="publication-details__form">
          <div className="publication-details__status-row">
            <div className="publication-details__status-wrap">
              <button
                type="button"
                className="publication-status-pill"
                disabled={!editable}
                onClick={() =>
                  statusOpen ? closeStatusMenu() : openStatusMenu()
                }
              >
                {/* Keyed so the new label fades in after a status is picked */}
                <span
                  key={currentStatus}
                  className="publication-status-pill__label"
                >
                  {currentStatus}
                </span>
              </button>
              {statusOpen && (
                <div
                  className={`publication-status-menu${
                    statusClosing ? ' publication-status-menu--closing' : ''
                  }`}
                >
                  {STATUSES.map(([value, label]) => {
                    // The API enforces this too; the UI just explains it
                    const blocked =
                      value === 'Can Be Shared' && !values.releaseFormsOnFile;
                    if (blocked) {
                      // Not a <button>: disabled buttons don't reliably fire
                      // hover events, and the tooltip hangs off the info icon
                      return (
                        <div
                          key={value}
                          className="publication-status-menu__blocked"
                          aria-disabled="true"
                        >
                          <span
                            className="publication-status-menu__info"
                            tabIndex={0}
                            aria-describedby="status-blocked-tooltip"
                          >
                            <img
                              src={InfoCircleIcon}
                              alt="Why is this unavailable?"
                              width={14}
                              height={14}
                            />
                            <span
                              id="status-blocked-tooltip"
                              role="tooltip"
                              className="publication-status-tooltip"
                            >
                              Release forms must be provided in order to share.
                              <img
                                className="publication-status-tooltip__arrow"
                                src={TooltipArrowIcon}
                                alt=""
                                width={12}
                                height={8}
                              />
                            </span>
                          </span>
                          {label}
                        </div>
                      );
                    }
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => {
                          saveImmediately('status', value);
                          closeStatusMenu();
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="publication-details__save-state" role="status">
              {savingField ? 'Saving…' : saveError ? '' : 'Saved'}
            </div>
          </div>

          <label className="publication-details__field">
            <span>Title</span>
            <input
              value={values.title ?? ''}
              disabled={!editable}
              onChange={(event) => changeText('title', event.target.value)}
              onBlur={() => {
                clearTimeout(timers.current.title);
                void save('title', { title: values.title });
              }}
            />
          </label>

          <label className="publication-details__field">
            <span>Byline</span>
            <input
              value={values.byline ?? ''}
              disabled={!editable}
              onChange={(event) => changeText('byline', event.target.value)}
              onBlur={() => {
                clearTimeout(timers.current.byline);
                void save('byline', { byline: values.byline });
              }}
            />
          </label>

          <label className="publication-details__field publication-details__description">
            <textarea
              aria-label="Description"
              placeholder="Add description."
              value={values.description ?? ''}
              disabled={!editable}
              onChange={(event) =>
                changeText('description', event.target.value)
              }
              onBlur={() => {
                clearTimeout(timers.current.description);
                void save('description', { description: values.description });
              }}
            />
          </label>

          {saveError && (
            <p className="publication-details__error">{saveError}</p>
          )}
        </div>
      </div>

      <table className="production-info-table publication-details__table">
        <tbody>
          <tr>
            <th>Publication Level</th>
            <td>
              <select
                className="publication-details__control"
                aria-label="Publication Level"
                value={values.pubLevel ?? values.pub_level ?? ''}
                disabled={!editable}
                onChange={(event) =>
                  saveImmediately('pub_level', event.target.value)
                }
              >
                {PUB_LEVELS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </td>
          </tr>
          <tr>
            <th>Publication Date</th>
            <td>
              <DatePickerField
                className="publication-details__date"
                ariaLabel="Publication Date"
                value={dateValue}
                disabled={!editable}
                onChange={(iso) => saveImmediately('publicationDate', iso)}
              />
            </td>
          </tr>
          <tr>
            <th>Genre(s)</th>
            <td>
              <MultiSelect
                label="Genre(s)"
                placeholder="Add field."
                options={GENRES}
                selected={genres}
                disabled={!editable}
                onChange={(value) => saveImmediately('genres', value)}
              />
            </td>
          </tr>
          <tr>
            <th>Theme(s)</th>
            <td>
              <MultiSelect
                label="Theme(s)"
                placeholder="Add themes."
                options={THEMES}
                selected={themes}
                disabled={!editable}
                onChange={(value) => saveImmediately('themes', value)}
              />
            </td>
          </tr>
          <tr>
            <th>Grade</th>
            <td>
              <EditableCell
                value={values.gradeLevel ?? null}
                placeholder="Add grade."
                disabled={!editable}
                onSave={(value) => persist({ gradeLevel: value })}
              />
            </td>
          </tr>
          <tr>
            <th>Program(s)</th>
            <td>
              <MultiSelect
                label="Program(s)"
                placeholder="Add programs."
                options={PROGRAM_OPTIONS.map((option) => option.displayLabel)}
                selected={programs}
                disabled={!editable}
                onChange={(value) => saveImmediately('programs', value)}
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};

const MultiSelect: React.FC<{
  label: string;
  placeholder: string;
  options: string[];
  selected: string[];
  disabled: boolean;
  onChange: (value: string[]) => void;
}> = ({ label, placeholder, options, selected, disabled, onChange }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  // "Genre(s)" -> "genre", for the "Search for a genre..." placeholder
  const noun = label.replace('(s)', '').toLowerCase();
  // Stored values outside the standard list (e.g. seeded program codes) stay listed
  const allOptions = [
    ...options,
    ...selected.filter((item) => !options.includes(item)),
  ];
  const filtered = allOptions.filter((option) =>
    option.toLowerCase().includes(query.toLowerCase()),
  );

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, [open]);

  const toggle = (option: string) =>
    onChange(
      selected.includes(option)
        ? selected.filter((item) => item !== option)
        : [...selected, option],
    );

  return (
    <div className="publication-details__multi">
      <div className="publication-details__multi-wrap" ref={wrapRef}>
        <div
          className={`publication-details__multi-control${
            open ? ' publication-details__multi-control--open' : ''
          }`}
          role="button"
          aria-label={label}
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled}
          onClick={() => !disabled && setOpen(true)}
          onKeyDown={(event) => {
            if (event.target === event.currentTarget && event.key === 'Enter') {
              setOpen(true);
            }
          }}
        >
          {selected.map((item) => (
            <span key={item} className="publication-details__chip">
              {item}
              {!disabled && open && (
                <button
                  type="button"
                  aria-label={`Remove ${item}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    toggle(item);
                  }}
                >
                  <img src={CloseIcon} alt="" width={16} height={16} />
                </button>
              )}
            </span>
          ))}
          {open ? (
            <>
              <input
                autoFocus
                className="publication-details__multi-search"
                placeholder={selected.length ? '' : `Search for a ${noun}...`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <img
                className="publication-details__multi-search-icon"
                src={SearchSelectIcon}
                alt=""
                width={20}
                height={20}
              />
            </>
          ) : (
            !selected.length && (
              <span className="publication-details__multi-placeholder">
                {placeholder}
              </span>
            )
          )}
        </div>
        {open && (
          <div className="publication-details__multi-menu">
            {filtered.map((option) => (
              <label key={option}>
                <input
                  type="checkbox"
                  checked={selected.includes(option)}
                  onChange={() => toggle(option)}
                />
                {option}
              </label>
            ))}
            {!filtered.length && (
              <p className="publication-details__multi-empty">No matches</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default PublicationDetailsView;
