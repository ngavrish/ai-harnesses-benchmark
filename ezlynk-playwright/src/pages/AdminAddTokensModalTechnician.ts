import { ADMIN_ADD_TOKENS_MODAL as data } from '../testdata/adminAddTokensModal.js';
import { AdminViewBalanceHistoryTechnician } from './AdminViewBalanceHistoryTechnician.js';

/**
 * Техник "Test Only Tech 1" кейса AA-901152-001 в отдельном браузерном контексте.
 * Регистрирует и подтверждает логин по письму, заполняет "Fill in to complete the registration"
 * (или просто входит, если техник уже готов) — это Preconditions кейса.
 */
export class AdminAddTokensModalTechnician extends AdminViewBalanceHistoryTechnician {
  /**
   * Построитель адресов техника кейса AA-901152-001 по номеру попытки.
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
