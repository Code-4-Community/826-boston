import { useState } from 'react';
import '../../containers/create-publication-modal/styles.css';
import apiClient from '../../api/apiClient';
import FormField from '../../components/FormField';

const MIN_GRADE = 1;
const MAX_GRADE = 12;

interface Props {
  anthologyId: number;
  onClose: () => void;
  onSaved: () => void;
}

export default function NewStoryDraftModal({
  anthologyId,
  onClose,
  onSaved,
}: Props) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [nameInBook, setNameInBook] = useState('');
  const [grade, setGrade] = useState('');
  const [classPeriod, setClassPeriod] = useState('');
  const [docLink, setDocLink] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const gradeNumber = grade.trim() === '' ? undefined : Number(grade);
  const isGradeValid =
    gradeNumber === undefined ||
    (Number.isInteger(gradeNumber) &&
      gradeNumber >= MIN_GRADE &&
      gradeNumber <= MAX_GRADE);
  const isValid =
    firstName.trim() && lastName.trim() && docLink.trim() && isGradeValid;

  const handleSave = async () => {
    if (!isValid) return;

    setSaving(true);
    setError(null);

    try {
      const author = await apiClient.createAuthor({
        name: `${firstName.trim()} ${lastName.trim()}`,
        nameInBook: nameInBook || undefined,
        classPeriod: classPeriod || undefined,
        grade: gradeNumber,
      });

      await apiClient.createStoryDraft({
        authorId: author.id,
        anthologyId: anthologyId,
        docLink: docLink.trim(),
      });

      onSaved();
      onClose();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to create story draft.';
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal">
        <div className="modal__header">
          <div className="modal__header-row">
            <h1 className="modal__title">New Story Draft</h1>
            <button className="modal__close" onClick={onClose}>
              ×
            </button>
          </div>
        </div>

        <div className="modal__body">
          {error && (
            <div className="field" style={{ color: 'var(--error, #d32f2f)' }}>
              {error}
            </div>
          )}

          <div className="field-row">
            <FormField label="First Name" required>
              <input
                className="input"
                placeholder="Author's first name"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                disabled={saving}
              />
            </FormField>
            <FormField label="Last Name" required>
              <input
                className="input"
                placeholder="Author's last name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                disabled={saving}
              />
            </FormField>
          </div>

          <FormField label="Name in Book">
            <input
              className="input"
              placeholder="Author's name as it appears in the book"
              value={nameInBook}
              onChange={(e) => setNameInBook(e.target.value)}
              disabled={saving}
            />
          </FormField>

          <div className="field-row">
            <FormField label="Grade">
              <input
                className="input"
                type="number"
                min={MIN_GRADE}
                max={MAX_GRADE}
                step={1}
                placeholder={`${MIN_GRADE}-${MAX_GRADE}`}
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                disabled={saving}
              />
            </FormField>
            <FormField label="Class Period">
              <input
                className="input"
                placeholder="e.g. Edwards 1/6"
                value={classPeriod}
                onChange={(e) => setClassPeriod(e.target.value)}
                disabled={saving}
              />
            </FormField>
          </div>

          <FormField label="Document Link" required>
            <input
              className="input"
              placeholder="Paste Google Doc or Drive link"
              value={docLink}
              onChange={(e) => setDocLink(e.target.value)}
              disabled={saving}
            />
          </FormField>
        </div>

        <div className="modal__footer">
          <div className="modal__footer-right">
            <button
              className="btn btn--secondary"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              className="btn btn--primary"
              onClick={handleSave}
              disabled={!isValid || saving}
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
