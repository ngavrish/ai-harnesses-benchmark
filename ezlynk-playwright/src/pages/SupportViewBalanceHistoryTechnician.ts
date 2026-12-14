import { SUPPORT_VIEW_BALANCE_HISTORY as data } from '../testdata/supportViewBalanceHistory.js';
import { AdminAddTokensTechnician } from './AdminAddTokensTechnician.w4.js';

/**
 * Техник "Test Only Tech 1" кейса AA-901362-001 в отдельном браузерном контексте.
 * Регистрирует и подтверждает логин по письму и заполняет "Fill in to complete the registration"
 * (или просто входит, если техник уже готов) — это Preconditions кейса.
 */
export class SupportViewBalanceHistoryTechnician extends AdminAddTokensTechnician {
  /**
   * Построитель адресов техника кейса AA-901362-001 по номеру попытки.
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
