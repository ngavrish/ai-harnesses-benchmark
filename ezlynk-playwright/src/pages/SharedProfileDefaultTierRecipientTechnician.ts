import type { Locator } from '@playwright/test';
import { SHARED_PROFILE_DEFAULT_TIER as data } from '../testdata/sharedProfileDefaultTier.js';
import { ShareUsesRecipientTechnician } from './ShareUsesRecipientTechnician.w2.js';

/**
 * Техник B кейса AA-900865-001 в отдельной сессии браузера: подтверждённый логин
 * с аккаунтом техника "AA-900865 tech B" (Preconditions).
 */
export class SharedProfileDefaultTierRecipientTechnician extends ShareUsesRecipientTechnician {
  /**
   * Построитель адресов техника B кейса AA-900865-001 по номеру попытки.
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

  /**
   * Находит видимые ссылки магазинов приложений онбординг-страницы: первой в DOM может идти
   * скрытая мобильная ссылка, которая так и не становится видимой.
   * @returns Локатор ссылок.
   */
  override get storeLinks(): Locator {
    return this.page.locator('app-mode-selector .mode-info a[href]:visible');
  }
}
