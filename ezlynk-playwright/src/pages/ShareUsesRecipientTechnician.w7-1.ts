import type { Locator } from '@playwright/test';
import { ECU_PROFILE_SHARE_USES as data } from '../testdata/ecuProfileShareUses.w5.js';
import { ShareRecipientTechnician } from './ShareRecipientTechnician.w7-1.js';

/**
 * Техник B кейса AA-900854-001 в отдельной сессии браузера: подтверждённый логин
 * с аккаунтом техника "AA-900854 tech B" (Preconditions).
 */
export class ShareUsesRecipientTechnician extends ShareRecipientTechnician {
  /**
   * Построитель адресов техника B по номеру попытки.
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
   * Находит видимую ссылку Customers: в портале нового техника первой в DOM идёт скрытая ссылка
   * старой боковой панели, поэтому первая ссылка из всех может так и не стать видимой.
   * @returns Локатор ссылки.
   */
  override get customersLink(): Locator {
    return this.page.locator('a[href="/wp/customers"]:visible').first();
  }

  /**
   * Preconditions техника B: подтверждённый логин с аккаунтом техника (роль проверяется по API);
   * портал техника B кейсу не нужен, поэтому его загрузка не ожидается.
   */
  override async prepareRecipient(): Promise<void> {
    this.email = await this.selectTechnicianEmail();
  }
}
