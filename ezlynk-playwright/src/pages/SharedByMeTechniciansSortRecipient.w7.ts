import { SHARED_BY_ME_TECHNICIANS_SORT as data } from '../testdata/sharedByMeTechniciansSort.w7.js';
import { ShareUsesRecipientTechnician } from './ShareUsesRecipientTechnician.w7-1.js';

/**
 * Техник C кейса AA-900836-001 в отдельной сессии браузера: подтверждённый логин с аккаунтом техника
 * "AA-900836 tech C <метка прогона>" (Preconditions).
 */
export class SharedByMeTechniciansSortRecipient extends ShareUsesRecipientTechnician {
  /**
   * Построитель адресов техника C по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildRecipientEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" техника C из Preconditions.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.recipientForm;
  }
}
