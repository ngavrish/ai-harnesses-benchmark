import { SHARED_PROFILE_TIERS as data } from '../testdata/sharedProfileTiers.js';
import { ShareUsesRecipientTechnician } from './ShareUsesRecipientTechnician.js';

/**
 * Техник B кейса AA-900864-001 в отдельной сессии браузера: подтверждённый логин
 * с аккаунтом техника "AA-900864 tech B" (Preconditions).
 */
export class SharedProfileTiersRecipientTechnician extends ShareUsesRecipientTechnician {
  /**
   * Построитель адресов техника B кейса AA-900864-001 по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildRecipientEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" техника B из Preconditions.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.recipientForm;
  }
}
