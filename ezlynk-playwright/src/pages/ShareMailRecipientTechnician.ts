import { test, type Locator } from '@playwright/test';
import { SHARE_MAIL_PROFILES as data } from '../testdata/shareMailProfiles.js';
import { ShareRecipientTechnician } from './ShareRecipientTechnician.js';

/**
 * Техник B кейса AA-900095-001 в отдельной сессии браузера: подтверждённый логин с аккаунтом
 * техника "AA-900095 tech B"; открывает ссылки на профили из письма о шаринге.
 */
export class ShareMailRecipientTechnician extends ShareRecipientTechnician {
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
   * Нажимает "Access now" в блоке TECHNICIAN, если вход привёл на выбор портала, и дожидается
   * портала техника B. После входа стенд может дольше обычного тайм-аута ожидания элемента
   * показывать пустую страницу, поэтому выбор портала и портал ждутся с тайм-аутом загрузки.
   */
  override async openTechnicianPortal(): Promise<void> {
    if (new URL(this.page.url()).pathname.startsWith('/wp/onboarding')) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов появляются после неё.
      await test.step(`Дождаться выбора портала [ссылка=${this.storeLinks}]`, () =>
        this.storeLinks.first().waitFor({ timeout: data.pageLoadTimeoutMs }));
      await this.click(this.technicianAccessNowButton);
    }
    await test.step(`Дождаться портала техника B [ссылка=${this.customersLink}]`, () =>
      this.customersLink.waitFor({ timeout: data.pageLoadTimeoutMs }));
  }

  /**
   * Находит имя профиля в последнем элементе хлебных крошек страницы профиля.
   * @returns Локатор имени профиля.
   */
  get profileBreadcrumbName(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last .item-title');
  }

  /**
   * Шаг 3: переходит по ссылке имени профиля из письма в сессии техника B и дожидается
   * страницы профиля (ссылка ведёт через редирект трекинга писем на страницу стенда).
   * @param href Адрес ссылки из письма.
   * @param name Имя профиля в письме (для отчёта).
   */
  async openMailLink(href: string, name: string): Promise<void> {
    await test.step(`Открыть ссылку профиля из письма [профиль=${name}]`, async () => {
      await this.page.goto(href, { timeout: data.pageLoadTimeoutMs });
      await this.page.waitForURL(
        (url) => url.origin === new URL(data.readEnv('WEB_BASE_URL')).origin,
        { timeout: data.pageLoadTimeoutMs, waitUntil: 'commit' },
      );
    });
    await this.profileBreadcrumbName.waitFor({ timeout: data.pageLoadTimeoutMs });
  }
}
