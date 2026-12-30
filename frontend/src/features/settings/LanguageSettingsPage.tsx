import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { languageSettingsSchema, type LanguageSettingsInput } from '@shared/index';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { FormField } from '@/components/common/FormField';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { COMPACT_SELECT_CLASS } from '@/hooks/useKeyboardFormNav';
import {
  formatBusinessDate,
  formatLocalDateTime,
  getTimezoneOptions,
  resolveTimezone,
} from '@/lib/date';

export function LanguageSettingsPage() {
  const { t } = useTranslation();
  const settings = useAppStore((s) => s.settings);
  const fontReport = useAppStore((s) => s.fontReport);
  const saveLanguageSettings = useAppStore((s) => s.saveLanguageSettings);
  const showToast = useAppStore((s) => s.showToast);

  const [submitError, setSubmitError] = React.useState('');
  const [clockTick, setClockTick] = React.useState(() => new Date());

  React.useEffect(() => {
    const timer = setInterval(() => setClockTick(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const {
    register,
    watch,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LanguageSettingsInput>({
    resolver: zodResolver(languageSettingsSchema),
    defaultValues: {
      language: settings?.language ?? 'en',
      timezone: resolveTimezone(settings?.timezone),
    },
  });

  React.useEffect(() => {
    if (settings) {
      reset({
        language: settings.language,
        timezone: resolveTimezone(settings.timezone),
      });
    }
  }, [reset, settings]);

  const watchedTimezone = watch('timezone');
  const timezoneOptions = React.useMemo(
    () => getTimezoneOptions(settings?.timezone),
    [settings?.timezone],
  );

  const onSubmit = async (values: LanguageSettingsInput) => {
    setSubmitError('');
    const res = await saveLanguageSettings(values);
    if (!res.ok) {
      setSubmitError(t(res.message));
      return;
    }
    showToast(t('settings.saved'), 'success');
  };

  return (
    <div className="flex flex-col lg:h-full lg:min-h-0">
      <PageHeader compact title={t('settings.title')} subtitle={t('settings.subtitle')} />

      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Panel compact title={t('settings.panelTitle')} className="mb-0 shrink-0">
          <form onSubmit={handleSubmit(onSubmit)} noValidate>
            <div className="grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-2">
              <FormField
                compact
                label={t('settings.language')}
                htmlFor="settings-language"
                error={errors.language?.message ? t(errors.language.message) : undefined}
              >
                <Select id="settings-language" className={COMPACT_SELECT_CLASS} {...register('language')}>
                  <option value="en">{t('settings.englishOption')}</option>
                  <option value="ur">{t('settings.urduOption')}</option>
                </Select>
              </FormField>

              <FormField
                compact
                label={t('settings.timezone')}
                htmlFor="settings-timezone"
                error={errors.timezone?.message ? t(errors.timezone.message) : undefined}
              >
                <Select id="settings-timezone" forceLtr className={COMPACT_SELECT_CLASS} {...register('timezone')}>
                  {timezoneOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </FormField>

              <div className="flex min-w-0 items-center gap-1.5">
                <span className="max-w-[46%] shrink-0 text-[11.5px] font-medium leading-[1.15] text-ink">
                  {t('settings.localDateTime')}
                </span>
                <div className="flex h-8 min-w-0 flex-1 items-center rounded-[6px] border border-line bg-canvas px-2.5 text-[12px] text-navy">
                  <bdi className="num-ltr truncate">{formatLocalDateTime(watchedTimezone, clockTick)}</bdi>
                </div>
              </div>

              <div className="flex min-w-0 items-center gap-1.5">
                <span className="max-w-[46%] shrink-0 text-[11.5px] font-medium leading-[1.15] text-ink">
                  {t('settings.businessDate')}
                </span>
                <div className="flex h-8 min-w-0 flex-1 items-center rounded-[6px] border border-line bg-canvas px-2.5 text-[12px] text-navy">
                  <bdi className="num-ltr truncate">
                    {settings?.businessDate ? formatBusinessDate(settings.businessDate) : '—'}
                  </bdi>
                </div>
              </div>

              <div className="flex min-w-0 items-center gap-1.5">
                <span className="max-w-[46%] shrink-0 text-[11.5px] font-medium leading-[1.15] text-ink">
                  {t('settings.printWidth')}
                </span>
                <div className="flex h-8 min-w-0 flex-1 items-center rounded-[6px] border border-line bg-canvas px-2.5 text-[12px] text-ink">
                  <span className="truncate">{t('settings.printWidthValue')}</span>
                </div>
              </div>

              <div className="flex min-w-0 items-center gap-1.5">
                <span className="max-w-[46%] shrink-0 text-[11.5px] font-medium leading-[1.15] text-ink">
                  {t('settings.currency')}
                </span>
                <div className="flex h-8 min-w-0 flex-1 items-center rounded-[6px] border border-line bg-canvas px-2.5 text-[12px] text-ink">
                  <span className="truncate">{t('settings.currencyValue')}</span>
                </div>
              </div>
            </div>

            <p className="mt-2.5 text-[11.5px] leading-snug text-muted">{t('settings.fontPolicy')}</p>

            {submitError ? (
              <div role="alert" className="mt-2 text-[12px] font-medium text-danger">
                {submitError}
              </div>
            ) : null}

            <div className="mt-3 flex items-center gap-2">
              <Button type="submit" size="sm" variant="primary" disabled={isSubmitting}>
                {t('settings.saveSettings')}
              </Button>
            </div>
          </form>
        </Panel>

        <Panel compact title={t('settings.fontStatusTitle')} className="mb-0 shrink-0">
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-line bg-canvas px-3 py-2">
              <span className="text-[12.5px] font-medium text-ink">{t('settings.interStatus')}</span>
              <Badge variant={fontReport?.interAvailable ? 'paid' : 'due'}>
                {fontReport?.interAvailable ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5" />
                )}
                <span>
                  {fontReport?.interAvailable ? t('settings.fontLoaded') : t('settings.fontMissing')}
                </span>
              </Badge>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-line bg-canvas px-3 py-2">
              <span className="text-[12.5px] font-medium text-ink">{t('settings.jameelStatus')}</span>
              <Badge variant={fontReport?.jameelNooriAvailable ? 'paid' : 'due'}>
                {fontReport?.jameelNooriAvailable ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5" />
                )}
                <span>
                  {fontReport?.jameelNooriAvailable
                    ? t('settings.fontLoaded')
                    : t('settings.fontMissing')}
                </span>
              </Badge>
            </div>

            {fontReport && !fontReport.jameelNooriAvailable ? (
              <div className="rounded-[6px] border border-[#f5d5a3] bg-[#fff4e5] px-3 py-2 text-[11.5px] leading-snug text-[#854d0e]">
                {t('settings.fontMissingDetail')}
              </div>
            ) : null}
          </div>
        </Panel>
      </div>
    </div>
  );
}
