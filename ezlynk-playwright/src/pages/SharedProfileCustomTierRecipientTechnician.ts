import { SHARED_PROFILE_CUSTOM_TIER as data } from '../testdata/sharedProfileCustomTier.js';
import { ShareUsesRecipientTechnician } from './ShareUsesRecipientTechnician.w2.js';

/**
 * Техник B кейса AA-900867-001 в отдельной сессии браузера: подтверждённый логин
 * с аккаунтом техника "AA-900867 tech B" (Preconditions).
 */
export class SharedProfileCustomTierRecipientTechnician extends ShareUsesRecipientTechnician {
  /**
   * Построитель адресов техника B кейса AA-900867-001 по номеру попытки.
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
