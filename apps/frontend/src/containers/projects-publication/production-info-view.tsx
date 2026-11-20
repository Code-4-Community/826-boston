import React, { useEffect, useState } from 'react';
import axios from 'axios';
import apiClient from '../../api/apiClient';
import { Anthology, ProductionInfo } from '../../types';
import EditableCell from './editable-cell';
import './production-info-view.css';

function getErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const message = (
      err.response?.data as { message?: string | string[] } | undefined
    )?.message;
    if (Array.isArray(message)) return message.join(', ');
    if (message) return message;
    return err.message;
  }
  return 'Something went wrong.';
}

interface Props {
  anthologyId: number;
  shopifyUrl?: string;
  isbn?: string;
  // Owner, Manager and admins; everyone else sees the values read-only
  canEdit?: boolean;
  releaseFormsOnFile?: boolean;
  releaseFormsUrl?: string | null;
  /** Called after release forms change so the status menu stays in sync. */
  onAnthologyChange?: (anthology: Anthology) => void;
}

const ProductionInfoView: React.FC<Props> = ({
  anthologyId,
  shopifyUrl: initialShopifyUrl,
  isbn: initialIsbn,
  canEdit = false,
  releaseFormsOnFile,
  releaseFormsUrl,
  onAnthologyChange,
}) => {
  const [productionInfo, setProductionInfo] = useState<ProductionInfo | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [shopifyUrl, setShopifyUrl] = useState(initialShopifyUrl);
  const [isbn, setIsbn] = useState(initialIsbn);

  const [formsOnFile, setFormsOnFile] = useState(!!releaseFormsOnFile);
  const [formsUrl, setFormsUrl] = useState(releaseFormsUrl ?? '');
  const [formsSaving, setFormsSaving] = useState(false);
  const [formsError, setFormsError] = useState<string | null>(null);

  useEffect(() => {
    setFormsOnFile(!!releaseFormsOnFile);
  }, [releaseFormsOnFile]);

  useEffect(() => {
    setFormsUrl(releaseFormsUrl ?? '');
  }, [releaseFormsUrl]);

  const saveReleaseForms = async (body: Record<string, unknown>) => {
    setFormsSaving(true);
    try {
      const updated = await apiClient.updateAnthology(anthologyId, body);
      setFormsOnFile(!!updated.releaseFormsOnFile);
      setFormsUrl(updated.releaseFormsUrl ?? '');
      onAnthologyChange?.(updated);
    } finally {
      setFormsSaving(false);
    }
  };

  const toggleReleaseForms = async (checked: boolean) => {
    setFormsError(null);
    try {
      await saveReleaseForms({ releaseFormsOnFile: checked });
    } catch (err) {
      setFormsError(`Failed to save: ${getErrorMessage(err)}`);
    }
  };

  // EditableCell shows its own error if this throws
  const saveReleaseFormsUrl = (value: string) =>
    saveReleaseForms({ releaseFormsUrl: value === '' ? null : value });

  useEffect(() => {
    setShopifyUrl(initialShopifyUrl);
  }, [initialShopifyUrl]);

  useEffect(() => {
    setIsbn(initialIsbn);
  }, [initialIsbn]);

  useEffect(() => {
    apiClient
      .getProductionInfo(anthologyId)
      .then((data) => {
        setProductionInfo(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [anthologyId]);

  const saveShopifyUrl = async (value: string) => {
    const updated = await apiClient.updateAnthology(anthologyId, {
      shopify_url: value === '' ? null : value,
    });
    setShopifyUrl(updated.shopify_url || updated.shopifyUrl);
  };

  const saveIsbn = async (value: string) => {
    const updated = await apiClient.updateAnthology(anthologyId, {
      isbn: value === '' ? null : value,
    });
    setIsbn(updated.isbn);
  };

  const saveProductionInfoField = async (
    field:
      | 'printed_by'
      | 'binding_type'
      | 'dimensions'
      | 'print_run'
      | 'printing_cost',
    rawValue: string,
  ) => {
    const isNumeric = field === 'print_run' || field === 'printing_cost';
    const value =
      rawValue === '' ? null : isNumeric ? Number(rawValue) : rawValue;

    const updated = productionInfo
      ? await apiClient.updateProductionInfo(productionInfo.id, {
          [field]: value,
        })
      : await apiClient.createProductionInfo({
          anthology_id: anthologyId,
          [field]: value,
        });

    setProductionInfo(updated);
  };

  if (loading) return <div className="production-info-loading">Loading...</div>;

  const rows: {
    label: string;
    placeholder: string;
    value: string | number | null;
    type?: 'text' | 'number';
    format?: (value: string | number) => string;
    requireNonNegative?: boolean;
    onSave: (value: string) => Promise<void>;
  }[] = [
    {
      label: 'Shopify URL',
      placeholder: 'Add URL.',
      value: shopifyUrl || null,
      onSave: saveShopifyUrl,
    },
    {
      label: 'Printer',
      placeholder: 'Add printer.',
      value: productionInfo?.printed_by ?? null,
      onSave: (value) => saveProductionInfoField('printed_by', value),
    },
    {
      label: 'Binding Type',
      placeholder: 'Add binding type.',
      value: productionInfo?.binding_type ?? null,
      onSave: (value) => saveProductionInfoField('binding_type', value),
    },
    {
      label: 'Book Dimensions',
      placeholder: 'Add book dimensions.',
      value: productionInfo?.dimensions ?? null,
      onSave: (value) => saveProductionInfoField('dimensions', value),
    },
    {
      label: '# of copies printed',
      placeholder: 'Add # of copies.',
      value: productionInfo?.print_run ?? null,
      type: 'number',
      requireNonNegative: true,
      onSave: (value) => saveProductionInfoField('print_run', value),
    },
    {
      label: 'Total printing cost',
      placeholder: 'Add printing cost.',
      value: productionInfo?.printing_cost ?? null,
      type: 'number',
      requireNonNegative: true,
      format: (value) => `$${Number(value).toFixed(2)}`,
      onSave: (value) => saveProductionInfoField('printing_cost', value),
    },
    {
      label: 'ISBN',
      placeholder: 'Add ISBN.',
      value: isbn || null,
      onSave: saveIsbn,
    },
  ];

  return (
    <div className="production-info">
      <table className="production-info-table">
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th>{row.label}</th>
              <td>
                <EditableCell
                  value={row.value}
                  placeholder={row.placeholder}
                  type={row.type}
                  format={row.format}
                  requireNonNegative={row.requireNonNegative}
                  readOnly={!canEdit}
                  onSave={row.onSave}
                />
              </td>
            </tr>
          ))}
          <tr>
            <th>Release Forms</th>
            <td>
              <label className="production-info-release-forms">
                <input
                  type="checkbox"
                  checked={formsOnFile}
                  disabled={!canEdit || formsSaving}
                  onChange={(event) =>
                    void toggleReleaseForms(event.target.checked)
                  }
                />
                Release forms on file
              </label>
              {formsError && (
                <span className="production-info-error">{formsError}</span>
              )}
            </td>
          </tr>
          <tr>
            <th>Release Forms Link</th>
            <td>
              {canEdit ? (
                <EditableCell
                  value={formsUrl || null}
                  placeholder="Add link (optional)."
                  onSave={saveReleaseFormsUrl}
                />
              ) : formsUrl ? (
                <a href={formsUrl} target="_blank" rel="noreferrer">
                  {formsUrl}
                </a>
              ) : (
                <span className="production-info-placeholder">—</span>
              )}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};

export default ProductionInfoView;
