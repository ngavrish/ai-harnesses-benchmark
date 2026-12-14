import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_OWN_SHARES_BLOCK as data } from '../testdata/ecuProfileOwnSharesBlock.js';
import { ShareRecipientTechnician } from './ShareRecipientTechnician.js';

/**
 * Второй получатель кейса AA-900358-001 в отдельной сессии браузера: подтверждённый логин
 * с аккаунтом техника "AA-900358 tech <метка прогона>" (Preconditions).
 */
export class OwnSharesBlockRecipientTechnician extends ShareRecipientTechnician {
  /**
   * Построитель адресов получателя по номеру попытки; повтор теста входит в адрес.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    const repeat = test.info().repeatEachIndex;
    return (attempt) => data.buildRecipientEmail(repeat, attempt);
  }

  /**
   * Данные страницы "Fill in to complete the registration" получателя из Preconditions.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.recipientForm;
  }

  /**
   * Находит видимую ссылку Customers: в портале нового техника первой в DOM идёт скрытая ссылка.
   * @returns Локатор ссылки.
   */
  override get customersLink(): Locator {
    return this.page.locator('a[href="/wp/customers"]:visible').first();
  }

  /**
   * Preconditions получателя: подтверждённый логин с аккаунтом техника; портал получателя кейсу
   * не нужен, поэтому его загрузка не ожидается.
   */
  override async prepareRecipient(): Promise<void> {
    this.email = await this.selectTechnicianEmail();
  }
}
