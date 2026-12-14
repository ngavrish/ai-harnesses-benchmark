import type { ComponentType } from 'react';
import type { ScreenProps } from '../Shell';
import { EntitiesScreen } from './Entities';
import { AssetsScreen } from './Assets';
import { ForecastScreen, PerformanceScreen } from './Performance';
import { PayablesScreen } from './Payables';
import { TaxScreen } from './Tax';
import { AccountingScreen } from './Accounting';
import { DocumentsScreen } from './Documents';
import { CalendarScreen } from './Calendar';
import { LegalScreen } from './Legal';

export const FO_SCREENS: { key: string; label: string; Component: ComponentType<ScreenProps> }[] = [
  { key: 'entities', label: 'Entities', Component: EntitiesScreen },
  { key: 'assets', label: 'Assets', Component: AssetsScreen },
  { key: 'performance', label: 'Performance', Component: PerformanceScreen },
  { key: 'payables', label: 'Payables', Component: PayablesScreen },
  { key: 'forecast', label: 'Forecast', Component: ForecastScreen },
  { key: 'tax', label: 'Tax', Component: TaxScreen },
  { key: 'accounting', label: 'Accounting', Component: AccountingScreen },
  { key: 'documents', label: 'Documents', Component: DocumentsScreen },
  { key: 'calendar', label: 'Calendar', Component: CalendarScreen },
  { key: 'legal', label: 'Legal', Component: LegalScreen },
];
