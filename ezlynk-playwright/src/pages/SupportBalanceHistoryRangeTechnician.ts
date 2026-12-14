import { SUPPORT_BALANCE_HISTORY_RANGE as data } from '../testdata/supportBalanceHistoryRange.js';
import { SupportBalanceHistoryTechnician } from './SupportBalanceHistoryTechnician.js';

/**
 * Техник "Test Only Tech 1" кейса AA-901364-001 в отдельном браузерном контексте
 * (Preconditions): собственный адрес с меткой кейса и прогона.
 */
export class SupportBalanceHistoryRangeTechnician extends SupportBalanceHistoryTechnician {
  /**
   * Построитель адресов техника кейса AA-901364-001 по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildEmail;
  }
}
