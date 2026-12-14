import { test } from '@playwright/test';
import { ADMIN_ADD_TOKENS as data } from '../testdata/adminAddTokens.js';
import { CustomersEmptyListPage } from './CustomersEmptyListPage.w4.js';

/**
 * Техник "AA-901153 tech" кейса AA-901153-001 в отдельном браузерном контексте.
 * Регистрирует и подтверждает логин по письму, заполняет "Fill in to complete the registration"
 * (или просто входит, если техник уже готов) — это Preconditions кейса.
 */
export class AdminAddTokensTechnician extends CustomersEmptyListPage {
  /**
   * Построитель адресов техника кейса AA-901153-001 по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" техника кейса AA-901153-001.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.technicianForm;
  }

  /**
   * Нажимает "Access now" в блоке TECHNICIAN онбординг-страницы, если вход привёл на неё,
   * и дожидается портала техника. После "Access now" стенд дольше 10 с показывает пустую
   * страницу "/" перед порталом, поэтому ссылка "Customers" ждётся с таймаутом загрузки страниц.
   */
  override async openTechnicianPortal(): Promise<void> {
    if (new URL(this.page.url()).pathname.startsWith(data.routes.onboarding)) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.waitFor(this.storeLinks.first());
      await this.click(this.technicianAccessNowButton);
    }
    await test.step(`Дождаться портала техника [локатор=${this.customersLink}]`, async () => {
      await this.customersLink.waitFor({ state: 'visible', timeout: data.pageLoadTimeoutMs });
    });
  }
}
