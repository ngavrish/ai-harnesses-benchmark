import { test, type Locator, type Response } from '@playwright/test';
import { SHARED_WITH_ME_EMPTY as data } from '../testdata/sharedWithMeEmpty.w5.js';
import { TechnicianReloginPage } from './TechnicianReloginPage.w5-1.js';

type SharedWithMeEmptyFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedWithMeEmptyFixtures.w5.js').test>[2]
>[0];

/**
 * Страница "Sharing To Techs" нового техника кейса AA-900839-001.
 * Preconditions готовят нового подтверждённого техника, которому никто не расшарил профили (регистрация,
 * письмо подтверждения по IMAP, "Access now" в TECHNICIAN, форма "Fill in to complete the registration"),
 * и открывают "Sharing To Techs" из бокового меню; сценарий открывает вкладку "SHARED WITH ME" и проверяет
 * плейсхолдер пустого списка; Cleanup удаляет письма подтверждения из ящика (данные стенда не меняются).
 */
export class SharedWithMeEmptyPage extends TechnicianReloginPage {
  /**
   * Построитель адресов техника кейса по номеру попытки с учётом номера повтора теста.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    const info = test.info();
    const repeat = info.repeatEachIndex + info.retry * 100;
    return (attempt) => data.buildEmail(repeat, attempt);
  }

  /**
   * Данные страницы "Fill in to complete the registration" из Preconditions кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.form;
  }

  /**
   * Находит пункт "Sharing To Techs" бокового меню.
   * @returns Локатор ссылки.
   */
  get sharingToTechsMenuItem(): Locator {
    return this.page
      .locator(`a.sidebar-item[href="${data.routes.sharedByMe}"]:visible`)
      .filter({ hasText: data.menuItem })
      .first();
  }

  /**
   * Находит вкладку "SHARED WITH ME" (верхний регистр задаёт CSS).
   * @returns Локатор вкладки.
   */
  get sharedWithMeTab(): Locator {
    return this.page.locator(`app-routed-tab a.tab[href="${data.routes.sharedWithMe}"]`);
  }

  /**
   * Находит видимый плейсхолдер пустого списка шар.
   * @returns Локатор плейсхолдера.
   */
  get emptySharesPlaceholder(): Locator {
    return this.page.locator('app-sharing-list app-table-empty-placeholder:visible');
  }

  /**
   * Находит заголовок плейсхолдера пустого списка шар.
   * @returns Локатор заголовка.
   */
  get emptySharesTitle(): Locator {
    return this.emptySharesPlaceholder.locator('h4');
  }

  /**
   * Preconditions: новый подтверждённый техник кейса авторизован, открыта страница "Sharing To Techs".
   */
  override async prepareCase(): Promise<void> {
    this.email = await this.selectTechnicianEmail();
    await this.openTechnicianPortal();
    await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    await this.closeSwitchAppsHint();
    await this.click(this.sharingToTechsMenuItem);
    await test.step(`Дождаться страницы Sharing To Techs [путь=${data.routes.sharedByMe}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.sharedByMe}(\\?|$)`), {
        timeout: data.pageLoadTimeoutMs,
      });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Нажимает "Access now" в блоке TECHNICIAN онбординг-страницы, если вход привёл на неё, и дожидается
   * портала техника. После "Access now" стенд дольше 10 с показывает пустую страницу "/" перед порталом,
   * поэтому ссылка "Customers" ждётся с таймаутом загрузки страниц.
   */
  override async openTechnicianPortal(): Promise<void> {
    if (new URL(this.page.url()).pathname.startsWith('/wp/onboarding')) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.waitFor(this.storeLinks.first());
      await this.click(this.technicianAccessNowButton);
    }
    await test.step(`Дождаться портала техника [локатор=${this.customersLink}]`, async () => {
      await this.customersLink.waitFor({ state: 'visible', timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Шаг 1: открывает вкладку "SHARED WITH ME" и читает число шар техника из ответа списка.
   * Непустой список означает невыполненные Preconditions ("никто не расшарил профили").
   */
  async openSharedWithMeTab(): Promise<void> {
    const listResponse = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.sharedWithMeListRequest),
    );
    await this.click(this.sharedWithMeTab);
    const response = await listResponse;
    await test.step(`Проверить пустой список шар техника [запрос=${data.sharedWithMeListRequest.path}]`, async () => {
      if (!response.ok())
        throw new Error(`GET ${data.sharedWithMeListRequest.path}: HTTP ${response.status()}`);
      const body = (await response.json()) as { countTotal?: number; records?: unknown[] };
      const sharesCount = body.countTotal ?? body.records?.length ?? 0;
      if (sharesCount !== 0)
        throw new Error(
          `Preconditions: новому технику расшарено ${sharesCount} групп в "SHARED WITH ME", нужно 0`,
        );
    });
    await test.step(`Дождаться вкладки SHARED WITH ME [путь=${data.routes.sharedWithMe}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.sharedWithMe}(\\?|$)`), {
        timeout: data.pageLoadTimeoutMs,
      });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900839-001: у техника, которому никто не расшарил профили, на вкладке "SHARED WITH ME"
   * отображается плейсхолдер "You don't have any ECU Profiles shared with you".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSharedWithMePlaceholder({
    sharedWithMeEmptyPage: sharing,
    expectedResult,
  }: SharedWithMeEmptyFixtures): Promise<void> {
    // Шаг 1: открыть вкладку "SHARED WITH ME".
    await sharing.openSharedWithMeTab();
    await sharing.checkVisibility(sharing.emptySharesPlaceholder, expectedResult);
    await sharing.checkText(sharing.emptySharesTitle, data.texts.placeholderTitle, expectedResult);
  }
}
