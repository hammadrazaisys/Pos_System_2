import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { ALL_UNITS, UOM_GROUPS, type UnitSelectionMode } from '@shared/index';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { Button } from '@/components/ui/button';

export function UnitsPage() {
  const { t } = useTranslation();
  const unitSettings = useAppStore((s) => s.unitSettings);
  const saveUnitSettings = useAppStore((s) => s.saveUnitSettings);
  const showToast = useAppStore((s) => s.showToast);

  const [mode, setMode] = React.useState<UnitSelectionMode>(unitSettings?.mode ?? 'all');
  const [selectedUnits, setSelectedUnits] = React.useState<string[]>(
    unitSettings?.enabledUnits ?? ALL_UNITS,
  );
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (unitSettings) {
      setMode(unitSettings.mode);
      setSelectedUnits(
        unitSettings.mode === 'all' ? ALL_UNITS : unitSettings.enabledUnits,
      );
    }
  }, [unitSettings]);

  const handleModeChange = (nextMode: UnitSelectionMode) => {
    setError('');
    setMode(nextMode);
    if (nextMode === 'all') {
      setSelectedUnits(ALL_UNITS);
    }
  };

  const toggleUnit = (unitName: string) => {
    if (mode === 'all') return;
    setError('');
    setSelectedUnits((prev) =>
      prev.includes(unitName) ? prev.filter((u) => u !== unitName) : [...prev, unitName],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await saveUnitSettings({
        mode,
        enabledUnits: mode === 'all' ? ALL_UNITS : selectedUnits,
      });
      if (!res.ok) {
        setError(t(res.message));
        return;
      }
      showToast(t('units.saved'), 'success');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col lg:h-full lg:min-h-0">
      <PageHeader compact title={t('units.title')} subtitle={t('units.subtitle')} />

      <Panel
        compact
        title={t('units.panelTitle')}
        className="mb-0 flex min-h-0 flex-1 flex-col"
        bodyClassName="flex min-h-0 flex-1 flex-col p-2.5"
      >
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] font-medium text-ink">
                <input
                  type="radio"
                  name="unitMode"
                  value="all"
                  checked={mode === 'all'}
                  onChange={() => handleModeChange('all')}
                  className="h-3.5 w-3.5 accent-brand"
                />
                <span>{t('units.allUnits')}</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] font-medium text-ink">
                <input
                  type="radio"
                  name="unitMode"
                  value="selected"
                  checked={mode === 'selected'}
                  onChange={() => handleModeChange('selected')}
                  className="h-3.5 w-3.5 accent-brand"
                />
                <span>{t('units.selectedOnly')}</span>
              </label>
            </div>
            <p className="text-[11.5px] text-muted">{t('units.helperText')}</p>
          </div>

          <div className="thin-scroll grid min-h-0 flex-1 grid-cols-1 content-start gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {UOM_GROUPS.map((group) => (
              <section
                key={group.category}
                className="flex flex-col gap-1.5 rounded-[7px] border border-line bg-surface p-2.5"
              >
                <h3 className="text-[12.5px] font-semibold text-navy">
                  {t(`units.categories.${group.category}`)}
                </h3>
                <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                  {group.units.map((u) => {
                    const checked = mode === 'all' || selectedUnits.includes(u.name);
                    return (
                      <label
                        key={u.name}
                        className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-ink"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={mode === 'all'}
                          onChange={() => toggleUnit(u.name)}
                          className="h-3.5 w-3.5 accent-brand disabled:opacity-60"
                        />
                        <span className="truncate">{t(`units.names.${u.name}`, { defaultValue: u.name })}</span>
                      </label>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-2">
            <div className="flex-1 border-s-[3px] border-[#7098c1] bg-[#f0f5fa] px-2.5 py-1.5 text-[11.5px] leading-snug text-[#445d79]">
              {t('units.callout')}
            </div>
            <div className="flex items-center gap-2">
              {error ? (
                <span role="alert" className="text-[12px] font-medium text-danger">
                  {error}
                </span>
              ) : null}
              <Button type="submit" size="sm" variant="primary" disabled={saving}>
                {t('units.saveUnits')}
              </Button>
            </div>
          </div>
        </form>
      </Panel>
    </div>
  );
}
