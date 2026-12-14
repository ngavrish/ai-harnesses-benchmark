import { test, type Locator, type Response } from '@playwright/test';
import { SHARED_BY_ME_EMPTY as data } from '../testdata/sharedByMeEmpty.w6.js';
import { TechnicianReloginPage } from './TechnicianReloginPage.w6-1.js';

type SharedByMeEmptyFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedByMeEmptyFixtures.w6.js').test>[2]
>[0];

/**
 * Страница "Sharing To Techs" нового техника кейса AA-900835-001.
 * Preconditions готовят нового подтверждённого техника без шар (регистрация, письмо подтверждения по IMAP,
 * "Access now" в TECHNICIAN, форма "Fill in to complete the registration") и открывают "Sharing To Techs"
 * из бокового меню; сценарий открывает вкладку "SHARED BY ME" и проверяет плейсхолдер пустого списка;
 * Cleanup удаляет письма подтверждения из ящика (данные стенда не меняются).
 */
export class SharedByMeEmptyPage extends TechnicianReloginPage {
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
   * Находит вкладку "SHARED BY ME" (верхний регистр задаёт CSS).
   * @returns Локатор вкладки.
   */
  get sharedByMeTab(): Locator {
    return this.page.locator(`app-routed-tab a.tab[href="${data.routes.sharedByMe}"]`);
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
   * Находит подсказку плейсхолдера пустого списка шар.
   * @returns Локатор подсказки.
   */
  get emptySharesMessage(): Locator {
    return this.emptySharesPlaceholder.locator('.message');
  }

  /**
   * Preconditions: новый подтверждённый техник кейса авторизован, открыта страница "Sharing To Techs"
   * (вкладка "SHARED BY ME"); список шар техника пуст.
   */
  override async prepareCase(): Promise<void> {
    this.email = await this.selectTechnicianEmail();
    await this.openTechnicianPortal();
    await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    await this.closeSwitchAppsHint();
    const sharesCount = await this.openSharingToTechs();
    if (sharesCount !== 0)
      throw new Error(
        `Preconditions: у нового техника ${sharesCount} строк шар в "SHARED BY ME", нужно 0`,
      );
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
   * Находит видимые строки списка шар.
   * @returns Локатор строк.
   */
  get shareRows(): Locator {
    return this.page.locator('app-sharing-list app-table-body-row:visible');
  }

  /**
   * Открывает "Sharing To Techs" из бокового меню, дожидается ответа на запрос списка, который отправило
   * приложение, и отрисовки списка, затем считает строки шар на экране.
   * @returns Число строк в списке "SHARED BY ME".
   */
  async openSharingToTechs(): Promise<number> {
    const listResponse = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.sharedByMeListRequest),
    );
    await this.click(this.sharingToTechsMenuItem);
    const response = await listResponse;
    return test.step(`Прочитать число строк шар на экране [локатор=${this.shareRows}]`, async () => {
      if (!response.ok())
        throw new Error(`GET ${data.sharedByMeListRequest.path}: HTTP ${response.status()}`);
      await this.shareRows
        .or(this.emptySharesPlaceholder)
        .first()
        .waitFor({ state: 'visible', timeout: data.pageLoadTimeoutMs });
      return this.shareRows.count();
    });
  }

  /**
   * Шаг 1: открывает вкладку "SHARED BY ME" и дожидается отрисовки списка.
   */
  async openSharedByMeTab(): Promise<void> {
    await this.click(this.sharedByMeTab);
    await test.step(`Дождаться вкладки SHARED BY ME [путь=${data.routes.sharedByMe}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.sharedByMe}(\\?|$)`), {
        timeout: data.pageLoadTimeoutMs,
      });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900835-001: у техника без шар на вкладке "SHARED BY ME" отображается плейсхолдер
   * "You haven't shared any ECU Profiles yet" с подсказкой "To start sharing, click New share.".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSharedByMePlaceholder({
    sharedByMeEmptyPage: sharing,
    expectedResult,
  }: SharedByMeEmptyFixtures): Promise<void> {
    // Шаг 1: открыть вкладку "SHARED BY ME".
    await sharing.openSharedByMeTab();
    await sharing.checkVisibility(sharing.emptySharesPlaceholder, data.expected.placeholder);
    await sharing.checkText(
      sharing.emptySharesTitle,
      data.texts.placeholderTitle,
      data.expected.placeholder,
    );
    await sharing.checkText(
      sharing.emptySharesMessage,
      data.texts.placeholderMessage,
      expectedResult,
    );
  }
}
