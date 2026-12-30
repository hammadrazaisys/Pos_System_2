import { useTranslation } from 'react-i18next';
import { Phone } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { Badge } from '@/components/ui/badge';

export function AboutPage() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col lg:h-full lg:min-h-0">
      <PageHeader compact title={t('about.title')} subtitle={t('about.subtitle')} />

      <Panel compact title={t('about.panelTitle')} className="mb-0 shrink-0">
        <div className="grid gap-3">
          <div className="space-y-1.5">
            <Badge variant="default">{t('about.edition')}</Badge>
            <p className="text-[12.5px] leading-relaxed text-ink">{t('about.description')}</p>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <section className="space-y-1 rounded-[7px] border border-line bg-canvas p-3">
              <h3 className="text-[13px] font-semibold text-navy">{t('about.companyHeading')}</h3>
              <p className="text-[12.5px] leading-relaxed text-ink">{t('about.companyDescription')}</p>
            </section>

            <section className="space-y-1.5 rounded-[7px] border border-line bg-canvas p-3">
              <h3 className="text-[13px] font-semibold text-navy">{t('about.contactHeading')}</h3>
              <p className="text-[12.5px] leading-relaxed text-ink">{t('about.contactDescription')}</p>
              <div className="inline-flex items-center gap-2 text-[13px] font-semibold text-brand">
                <Phone className="h-3.5 w-3.5" />
                <bdi dir="ltr">{t('about.contactPhone')}</bdi>
              </div>
            </section>
          </div>
        </div>
      </Panel>
    </div>
  );
}
