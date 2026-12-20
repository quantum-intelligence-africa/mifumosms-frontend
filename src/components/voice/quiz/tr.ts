// Quiz admin strings are kept bilingual inline (en, sw) via this helper rather than in the global compile-checked
// translations dictionary — the quiz is a self-contained admin area and this keeps its copy in one place per component.
import { useLanguage } from '@/hooks/useLanguage';

export function useTr() {
  const { language } = useLanguage();
  return (en: string, sw: string) => (language === 'sw' ? sw : en);
}

export const REWARD_TYPE_LABELS: Record<string, string> = {
  airtime: 'Airtime',
  mobile_money: 'Mobile money',
  cash: 'Cash',
  merchandise: 'Merchandise',
  educational: 'Educational',
  other: 'Other',
};
