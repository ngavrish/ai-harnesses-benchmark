import { ADMIN_BALANCE_HISTORY_CSV as data } from '../testdata/adminBalanceHistoryCsv.js';
import { AdminBalanceHistoryRangeTechnician } from './AdminBalanceHistoryRangeTechnician.js';

/**
 * Техник "Test Only Tech 1" кейса AA-901151-001 в отдельном браузерном контексте со своим адресом
 * +aa901151[-N]-<метка прогона> (Preconditions кейса).
 */
export class AdminBalanceHistoryCsvTechnician extends AdminBalanceHistoryRangeTechnician {
  /**
   * Построитель адресов техника кейса AA-901151-001 по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" техника "Test Only Tech 1".
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.technicianForm;
  }
}
