'use client';
import React, { useState } from 'react';
import {
  BarcodeTemplate,
  DEFAULT_A4_CONFIG,
  DEFAULT_THERMAL_CONFIG,
  LabelLayoutConfig,
  PaperFormatType,
  normalizeLayoutConfig,
} from '@/lib/barcode-studio/types';
import {
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  restoreDefaultTemplates,
  setDefaultTemplate,
  updateTemplate,
} from '@/lib/barcode-studio/apiClient';
import { calculateLayoutMetrics } from '@/lib/barcode-studio/layoutEngine';
import {
  CheckCircle2,
  Copy,
  Edit3,
  FileSpreadsheet,
  Plus,
  Receipt,
  RotateCcw,
  Star,
  Trash2,
  X,
} from 'lucide-react';

interface TemplatesPanelProps {
  templates: BarcodeTemplate[];
  currentConfig: LabelLayoutConfig;
  canManage: boolean;
  onRefresh: () => Promise<void>;
  onApply: (template: BarcodeTemplate) => void;
  onNotice: (msg: string, tone?: 'success' | 'error') => void;
}

export function TemplatesPanel({
  templates,
  currentConfig,
  canManage,
  onRefresh,
  onApply,
  onNotice,
}: TemplatesPanelProps) {
  const [filter, setFilter] = useState<'ALL' | PaperFormatType>('ALL');
  const [editing, setEditing] = useState<BarcodeTemplate | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formFormat, setFormFormat] = useState<PaperFormatType>('THERMAL_ROLL');
  const [formDefault, setFormDefault] = useState(false);
  const [formConfig, setFormConfig] = useState<LabelLayoutConfig>(DEFAULT_THERMAL_CONFIG);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const openCreateModal = (useCurrent = true) => {
    setEditing(null);
    setFormName('');
    setFormDesc('');
    const cfg = useCurrent ? { ...currentConfig } : { ...DEFAULT_THERMAL_CONFIG };
    setFormFormat(cfg.formatType);
    setFormConfig(cfg);
    setFormDefault(false);
    setFormError(null);
    setIsCreating(true);
  };

  const openEditModal = (tpl: BarcodeTemplate) => {
    setIsCreating(false);
    setEditing(tpl);
    setFormName(tpl.name);
    setFormDesc(tpl.description || '');
    setFormFormat(tpl.formatType);
    setFormConfig(normalizeLayoutConfig({ ...tpl.config, formatType: tpl.formatType }));
    setFormDefault(tpl.isDefault);
    setFormError(null);
  };

  const closeModal = () => {
    setIsCreating(false);
    setEditing(null);
    setFormError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      setFormError('Template name is required.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const normalized = normalizeLayoutConfig({ ...formConfig, formatType: formFormat });
      if (editing) {
        await updateTemplate(editing.id, {
          name: formName.trim(),
          description: formDesc.trim(),
          formatType: formFormat,
          isDefault: formDefault,
          config: normalized,
        });
        onNotice(`Template "${formName.trim()}" updated.`);
      } else {
        await createTemplate({
          name: formName.trim(),
          description: formDesc.trim(),
          formatType: formFormat,
          isDefault: formDefault,
          config: normalized,
        });
        onNotice(`Template "${formName.trim()}" created.`);
      }
      closeModal();
      await onRefresh();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save template.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (tpl: BarcodeTemplate) => {
    setBusyId(tpl.id);
    try {
      await duplicateTemplate(tpl.id);
      onNotice(`Duplicated "${tpl.name}".`);
      await onRefresh();
    } catch (err: unknown) {
      onNotice(err instanceof Error ? err.message : 'Duplicate failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSetDefault = async (tpl: BarcodeTemplate) => {
    setBusyId(tpl.id);
    try {
      await setDefaultTemplate(tpl.id);
      onNotice(`"${tpl.name}" set as default for ${tpl.formatType === 'A4_SHEET' ? 'A4 Sheets' : 'Thermal Rolls'}.`);
      await onRefresh();
    } catch (err: unknown) {
      onNotice(err instanceof Error ? err.message : 'Failed to set default.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (tpl: BarcodeTemplate) => {
    if (!window.confirm(`Delete template "${tpl.name}"? Existing print history will be preserved.`)) return;
    setBusyId(tpl.id);
    try {
      await deleteTemplate(tpl.id);
      onNotice(`Template "${tpl.name}" deleted.`);
      await onRefresh();
    } catch (err: unknown) {
      onNotice(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRestoreDefaults = async () => {
    if (!window.confirm('Restore the 5 starter templates? Your custom templates will not be removed.')) return;
    setBusyId('restore');
    try {
      await restoreDefaultTemplates();
      onNotice('Starter templates restored.');
      await onRefresh();
    } catch (err: unknown) {
      onNotice(err instanceof Error ? err.message : 'Failed to restore templates.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const visible = templates.filter((t) => filter === 'ALL' || t.formatType === filter);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-[#E9E0D3] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {(['ALL', 'A4_SHEET', 'THERMAL_ROLL'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                filter === f
                  ? 'bg-[#25A56A] text-white border-[#25A56A]'
                  : 'bg-[#FFF8ED] text-[#77716C] border-[#E9E0D3] hover:border-[#25A56A]/40'
              }`}
            >
              {f === 'ALL' ? `All (${templates.length})` : f === 'A4_SHEET' ? 'A4 Sheet' : 'Thermal Roll'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {canManage && (
            <>
              <button
                type="button"
                disabled={busyId === 'restore'}
                onClick={handleRestoreDefaults}
                className="px-3 py-2 rounded-xl border border-[#E9E0D3] hover:bg-[#FFF8ED] text-[#5A544E] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Restore Defaults
              </button>
              <button
                type="button"
                onClick={() => openCreateModal(true)}
                className="px-3.5 py-2 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" /> New Template
              </button>
            </>
          )}
        </div>
      </div>

      {/* Template Cards */}
      {visible.length === 0 ? (
        <div className="bg-white border border-[#E9E0D3] rounded-2xl p-10 text-center text-xs text-[#77716C]">
          No barcode templates found for this filter.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visible.map((tpl) => {
            const cfg = normalizeLayoutConfig({ ...tpl.config, formatType: tpl.formatType });
            const m = calculateLayoutMetrics(cfg, 1);
            const busy = busyId === tpl.id;
            return (
              <div
                key={tpl.id}
                className={`bg-white rounded-2xl border p-4 flex flex-col gap-3 transition shadow-xs hover:shadow-md ${
                  tpl.isDefault ? 'border-[#25A56A]/50 ring-1 ring-[#25A56A]/10' : 'border-[#E9E0D3]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        tpl.formatType === 'A4_SHEET'
                          ? 'bg-[#E9F8F0] text-[#25A56A]'
                          : 'bg-[#F5EFE4] text-[#5A544E]'
                      }`}
                    >
                      {tpl.formatType === 'A4_SHEET' ? (
                        <FileSpreadsheet className="w-4 h-4" />
                      ) : (
                        <Receipt className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm text-[#24212C] truncate">{tpl.name}</h3>
                      <span className="text-[10px] text-[#77716C] block">
                        {tpl.formatType === 'A4_SHEET' ? 'A4 Sheet' : 'Thermal Roll'} • {tpl.isSystem ? 'Starter' : 'Custom'}
                      </span>
                    </div>
                  </div>
                  {tpl.isDefault && (
                    <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#25A56A] text-white shrink-0">
                      <Star className="w-2.5 h-2.5 fill-current" /> Default
                    </span>
                  )}
                </div>

                {tpl.description && (
                  <p className="text-[11px] text-[#77716C] line-clamp-2 leading-relaxed">{tpl.description}</p>
                )}

                <div className="rounded-xl bg-[#FFF8ED] border border-[#E9E0D3]/60 p-2.5 text-[10px] space-y-1 font-mono text-[#77716C]">
                  <div className="flex justify-between">
                    <span>Dimensions:</span>
                    <strong className="text-[#24212C]">{m.labelWidthMm}×{m.labelHeightMm} mm</strong>
                  </div>
                  {tpl.formatType === 'A4_SHEET' ? (
                    <div className="flex justify-between">
                      <span>Grid:</span>
                      <strong className="text-[#24212C]">{cfg.columns}×{cfg.rows} ({m.labelsPerPage}/page)</strong>
                    </div>
                  ) : (
                    <div className="flex justify-between">
                      <span>Roll Width / Gap:</span>
                      <strong className="text-[#24212C]">{cfg.rollWidthMm} mm / {cfg.rollGapMm} mm</strong>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1 pt-1">
                    {cfg.showProductName && <span className="px-1.5 py-0.5 rounded bg-white border border-[#E9E0D3]">Name</span>}
                    {cfg.showPrice && <span className="px-1.5 py-0.5 rounded bg-white border border-[#E9E0D3]">Price</span>}
                    {cfg.showBarcodeNumber && <span className="px-1.5 py-0.5 rounded bg-white border border-[#E9E0D3]">Digits</span>}
                    {cfg.showSku && <span className="px-1.5 py-0.5 rounded bg-white border border-[#E9E0D3]">SKU</span>}
                  </div>
                </div>

                <div className="mt-auto pt-1 flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onApply(tpl)}
                    className="flex-1 px-3 py-2 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Use Template
                  </button>

                  {canManage && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openEditModal(tpl)}
                        title="Edit template"
                        className="p-2 rounded-xl border border-[#E9E0D3] hover:border-[#25A56A]/50 hover:text-[#25A56A] text-[#77716C] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDuplicate(tpl)}
                        title="Duplicate template"
                        className="p-2 rounded-xl border border-[#E9E0D3] hover:border-[#25A56A]/50 hover:text-[#25A56A] text-[#77716C] cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {!tpl.isDefault && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSetDefault(tpl)}
                          title="Set as default for this format"
                          className="p-2 rounded-xl border border-[#E9E0D3] hover:border-amber-400 hover:text-amber-600 text-[#77716C] cursor-pointer"
                        >
                          <Star className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(tpl)}
                        title="Delete template"
                        className="p-2 rounded-xl border border-[#E9E0D3] hover:border-red-300 hover:text-red-600 text-[#77716C] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {(isCreating || editing) && (
        <div className="fixed inset-0 z-50 bg-[#24212C]/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#E9E0D3] w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-[#E9E0D3] flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#24212C]">
                {editing ? `Edit Template — ${editing.name}` : 'Create Barcode Template'}
              </h3>
              <button type="button" onClick={closeModal} className="p-1.5 rounded-lg text-[#77716C] hover:bg-[#F5EFE4] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-[#5A544E] mb-1">Template Name *</label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Supermarket 50x30 Shelf Sticker"
                  className="w-full px-3 py-2 rounded-xl border border-[#D6CCBD] focus:outline-none focus:border-[#25A56A]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#5A544E] mb-1">Description</label>
                <input
                  type="text"
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Short note on when to use this template"
                  className="w-full px-3 py-2 rounded-xl border border-[#D6CCBD] focus:outline-none focus:border-[#25A56A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#5A544E] mb-1">Format Type</label>
                  <select
                    value={formFormat}
                    onChange={(e) => {
                      const next = e.target.value as PaperFormatType;
                      setFormFormat(next);
                      setFormConfig(
                        next === 'A4_SHEET'
                          ? { ...DEFAULT_A4_CONFIG, ...formConfig, formatType: 'A4_SHEET' }
                          : { ...DEFAULT_THERMAL_CONFIG, ...formConfig, formatType: 'THERMAL_ROLL' }
                      );
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#D6CCBD] bg-white font-bold focus:outline-none focus:border-[#25A56A]"
                  >
                    <option value="THERMAL_ROLL">Continuous Thermal Roll</option>
                    <option value="A4_SHEET">A4 Barcode Sheet</option>
                  </select>
                </div>

                {formFormat === 'THERMAL_ROLL' ? (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="font-semibold text-[#5A544E] block mb-1">Width (mm)</span>
                      <input
                        type="number"
                        min={20}
                        max={210}
                        value={formConfig.rollWidthMm}
                        onChange={(e) => setFormConfig({ ...formConfig, rollWidthMm: Number(e.target.value) || 50, rollPreset: 'CUSTOM' })}
                        className="w-full px-2.5 py-2 rounded-xl border border-[#D6CCBD] font-mono font-bold"
                      />
                    </label>
                    <label className="block">
                      <span className="font-semibold text-[#5A544E] block mb-1">Height (mm)</span>
                      <input
                        type="number"
                        min={12}
                        max={200}
                        value={formConfig.labelHeightMm}
                        onChange={(e) => setFormConfig({ ...formConfig, labelHeightMm: Number(e.target.value) || 30 })}
                        className="w-full px-2.5 py-2 rounded-xl border border-[#D6CCBD] font-mono font-bold"
                      />
                    </label>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="font-semibold text-[#5A544E] block mb-1">Columns</span>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={formConfig.columns}
                        onChange={(e) => setFormConfig({ ...formConfig, columns: Number(e.target.value) || 3 })}
                        className="w-full px-2.5 py-2 rounded-xl border border-[#D6CCBD] font-mono font-bold"
                      />
                    </label>
                    <label className="block">
                      <span className="font-semibold text-[#5A544E] block mb-1">Rows</span>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={formConfig.rows}
                        onChange={(e) => setFormConfig({ ...formConfig, rows: Number(e.target.value) || 8 })}
                        className="w-full px-2.5 py-2 rounded-xl border border-[#D6CCBD] font-mono font-bold"
                      />
                    </label>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {([
                  ['showProductName', 'Name'],
                  ['showPrice', 'Price'],
                  ['showBarcodeNumber', 'Digits'],
                  ['showSku', 'SKU'],
                ] as Array<[keyof LabelLayoutConfig, string]>).map(([k, lbl]) => (
                  <label key={k} className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-[#E9E0D3] cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={Boolean(formConfig[k])}
                      onChange={(e) => setFormConfig({ ...formConfig, [k]: e.target.checked })}
                      className="accent-[#25A56A]"
                    />
                    {lbl}
                  </label>
                ))}
              </div>

              <label className="flex items-center gap-2 font-semibold text-[#5A544E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={formDefault}
                  onChange={(e) => setFormDefault(e.target.checked)}
                  className="accent-[#25A56A]"
                />
                Set as default template for {formFormat === 'A4_SHEET' ? 'A4 Sheets' : 'Thermal Rolls'}
              </label>

              {formError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700">{formError}</div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E9E0D3]/60">
                <button type="button" onClick={closeModal} className="px-4 py-2 rounded-xl border border-[#E9E0D3] font-semibold text-[#5A544E] hover:bg-[#FFF8ED] cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] disabled:opacity-50 text-white font-bold cursor-pointer">
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
