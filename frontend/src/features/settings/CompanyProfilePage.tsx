import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { ImageOff, Upload } from 'lucide-react';
import { companyProfileSchema, type CompanyProfileInput } from '@shared/index';
import { processUploadedImage } from '@/lib/image';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { FormField } from '@/components/common/FormField';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { COMPACT_INPUT_CLASS } from '@/hooks/useKeyboardFormNav';

export function CompanyProfilePage() {
  const { t } = useTranslation();
  const settings = useAppStore((s) => s.settings);
  const saveCompanyProfile = useAppStore((s) => s.saveCompanyProfile);
  const showToast = useAppStore((s) => s.showToast);

  const [submitError, setSubmitError] = React.useState('');
  const [logoError, setLogoError] = React.useState('');
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const {
    register,
    watch,
    setValue,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CompanyProfileInput>({
    resolver: zodResolver(companyProfileSchema),
    defaultValues: {
      businessName: settings?.businessName ?? '',
      businessNameUr: settings?.businessNameUr ?? '',
      address: settings?.address ?? '',
      addressUr: settings?.addressUr ?? '',
      phone: settings?.phone ?? '',
      email: settings?.email ?? '',
      logoDataUrl: settings?.logoDataUrl ?? '',
    },
  });

  React.useEffect(() => {
    if (settings) {
      reset({
        businessName: settings.businessName,
        businessNameUr: settings.businessNameUr,
        address: settings.address,
        addressUr: settings.addressUr,
        phone: settings.phone,
        email: settings.email,
        logoDataUrl: settings.logoDataUrl,
      });
    }
  }, [reset, settings]);

  const currentLogo = watch('logoDataUrl');

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setLogoError('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await processUploadedImage(file);
      setValue('logoDataUrl', dataUrl, { shouldDirty: true, shouldValidate: true });
    } catch (err) {
      const msgKey = err instanceof Error ? err.message : 'company.invalidLogoError';
      setLogoError(t(msgKey));
    } finally {
      e.target.value = '';
    }
  };

  const handleRemoveLogo = () => {
    setLogoError('');
    setValue('logoDataUrl', '', { shouldDirty: true, shouldValidate: true });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const onSubmit = async (values: CompanyProfileInput) => {
    setSubmitError('');
    const res = await saveCompanyProfile(values);
    if (!res.ok) {
      setSubmitError(t(res.message));
      return;
    }
    showToast(t('company.saved'), 'success');
  };

  return (
    <div className="flex flex-col lg:h-full lg:min-h-0">
      <PageHeader compact title={t('company.title')} subtitle={t('company.subtitle')} />

      <Panel compact title={t('company.panelTitle')} className="mb-0 shrink-0">
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
            <div className="grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-2">
              <FormField
                compact
                label={t('company.businessName')}
                htmlFor="company-name"
                required
                error={errors.businessName?.message ? t(errors.businessName.message) : undefined}
              >
                <Input id="company-name" className={COMPACT_INPUT_CLASS} {...register('businessName')} />
              </FormField>

              <FormField
                compact
                label={t('company.businessNameUr')}
                htmlFor="company-name-ur"
                error={
                  errors.businessNameUr?.message ? t(errors.businessNameUr.message) : undefined
                }
              >
                <Input id="company-name-ur" dir="rtl" className={COMPACT_INPUT_CLASS} {...register('businessNameUr')} />
              </FormField>

              <FormField
                compact
                label={t('company.address')}
                htmlFor="company-address"
                error={errors.address?.message ? t(errors.address.message) : undefined}
              >
                <Input id="company-address" className={COMPACT_INPUT_CLASS} {...register('address')} />
              </FormField>

              <FormField
                compact
                label={t('company.addressUr')}
                htmlFor="company-address-ur"
                error={errors.addressUr?.message ? t(errors.addressUr.message) : undefined}
              >
                <Input id="company-address-ur" dir="rtl" className={COMPACT_INPUT_CLASS} {...register('addressUr')} />
              </FormField>

              <FormField
                compact
                label={t('company.phone')}
                htmlFor="company-phone"
                error={errors.phone?.message ? t(errors.phone.message) : undefined}
              >
                <Input id="company-phone" type="tel" className={COMPACT_INPUT_CLASS} {...register('phone')} />
              </FormField>

              <FormField
                compact
                label={t('company.email')}
                htmlFor="company-email"
                error={errors.email?.message ? t(errors.email.message) : undefined}
              >
                <Input id="company-email" type="email" className={COMPACT_INPUT_CLASS} {...register('email')} />
              </FormField>

              <div className="mt-1 flex items-center gap-2 md:col-span-2">
                <Button type="submit" size="sm" variant="primary" disabled={isSubmitting}>
                  {t('common.save')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    if (settings) {
                      reset({
                        businessName: settings.businessName,
                        businessNameUr: settings.businessNameUr,
                        address: settings.address,
                        addressUr: settings.addressUr,
                        phone: settings.phone,
                        email: settings.email,
                        logoDataUrl: settings.logoDataUrl,
                      });
                    }
                  }}
                >
                  {t('common.cancel')}
                </Button>
              </div>
            </div>

            <div className="grid gap-1.5">
              <span className="text-[11.5px] font-medium text-ink">{t('company.logoLabel')}</span>
              <div className="flex min-h-[108px] items-center justify-center rounded-[7px] border border-line bg-brand-tint p-2.5">
                {currentLogo ? (
                  <img
                    src={currentLogo}
                    alt={t('company.logoLabel')}
                    className="erp-logo-unframed max-h-[80px] max-w-[180px]"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-center text-[11.5px] text-muted">
                    <ImageOff className="h-4 w-4" />
                    <span>{t('company.noLogo')}</span>
                  </div>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoChange}
                className="sr-only"
                id="company-logo-input"
              />
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{t('company.uploadLogo')}</span>
                </Button>
                {currentLogo ? (
                  <Button type="button" size="sm" variant="danger" onClick={handleRemoveLogo}>
                    {t('company.removeLogo')}
                  </Button>
                ) : null}
              </div>
              <span className="text-[10.5px] leading-snug text-muted">{t('company.logoHint')}</span>
              {logoError ? (
                <span role="alert" className="text-[11.5px] text-danger">
                  {logoError}
                </span>
              ) : null}
            </div>
          </div>

          {submitError ? (
            <div role="alert" className="mt-2 text-[12px] font-medium text-danger">
              {submitError}
            </div>
          ) : null}
        </form>
      </Panel>
    </div>
  );
}
