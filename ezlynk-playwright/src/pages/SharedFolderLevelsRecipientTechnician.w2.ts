import { SHARED_FOLDER_LEVELS as data } from '../testdata/sharedFolderLevels.js';
import { ShareUsesRecipientTechnician } from './ShareUsesRecipientTechnician.w2.js';

/**
 * Техник B кейса AA-900870-001 в отдельной сессии браузера: подтверждённый логин
 * с аккаунтом техника "AA-900870 tech B" (Preconditions).
 */
export class SharedFolderLevelsRecipientTechnician extends ShareUsesRecipientTechnician {
  /**
   * Построитель адресов техника B кейса AA-900870-001 по номеру попытки.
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
