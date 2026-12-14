import { test, type Page } from '@playwright/test';
import { TECH_CCPA_LINK_OPENS_PAGE as data } from '../testdata/techCcpaLinkOpensPage.js';
import { TechCcpaMenuLinkOrderPage } from './TechCcpaMenuLinkOrderPage.js';

type TechCcpaLinkOpensPageFixtures = Parameters<
  Parameters<typeof import('../testdata/techCcpaLinkOpensPageFixtures.js').test>[2]
>[0];

/**
 * Меню пользователя техника A кейса AA-901123-001.
 * Preconditions (вход техником A, стартовая страница) и шаг 1 наследуются от TechCcpaMenuLinkOrderPage;
 * шаг 2 — переход по ссылке CCPA; Cleanup — возврат на стартовую страницу кнопкой "Назад".
 */
export class TechCcpaLinkOpensPage extends TechCcpaMenuLinkOrderPage {
  /** Адрес стартовой страницы, открывшейся сразу после входа. */
  startUrl = '';

  /** Вкладка, в которой открылась страница по ссылке CCPA. */
  ccpaPage: Page | undefined;

  /**
   * Выполняет Preconditions и запоминает адрес стартовой страницы.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    this.startUrl = this.page.url();
  }

  /**
   * Шаг 2: выбирает в меню ссылку CCPA и запоминает вкладку, где открылась страница
   * (ссылка может открыть новую вкладку).
   */
  async openCcpaLink(): Promise<void> {
    const link = this.getMenuLinkItem(data.texts.ccpaLink).locator(':scope > a');
    const newTab = this.page
      .context()
      .waitForEvent('page', { timeout: data.newTabTimeoutMs })
      .catch(() => undefined);
    await this.click(link);
    const ccpaPage = (await newTab) ?? this.page;
    this.ccpaPage = ccpaPage;
    await test.step(`Дождаться загрузки страницы по ссылке [ссылка=${data.texts.ccpaLink}]`, async () => {
      await ccpaPage.waitForLoadState('domcontentloaded', { timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Cleanup: возвращается на стартовую страницу кнопкой "Назад" браузера.
   * Если страница CCPA открылась в новой вкладке, закрывает её — исходная вкладка остаётся на стартовой странице.
   * Сбой не скрывает ошибку теста и записывается в аннотации.
   */
  async goBackToStartPage(): Promise<void> {
    try {
      await test.step(`Нажать "Назад" браузера [стартовая_страница=${this.startUrl}]`, async () => {
        if (this.ccpaPage && this.ccpaPage !== this.page) {
          await this.ccpaPage.close();
          await this.page.bringToFront();
        } else if (this.ccpaPage) {
          await this.page.goBack({ timeout: data.loadTimeoutMs });
        }
        if (this.startUrl) {
          await this.page.waitForURL(this.startUrl, { timeout: data.loadTimeoutMs });
        }
      });
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Стартовая страница не восстановлена: ${String(error)}`,
      });
    }
  }

  /**
   * Сценарий AA-901123-001: ссылка CCPA в меню техника открывает страницу из Expected 2.1.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.1.
   */
  static async checkCcpaLinkOpensPage({
    techCcpaLinkOpensPage: menu,
    expectedResult,
  }: TechCcpaLinkOpensPageFixtures): Promise<void> {
    // Шаг 1: открыть меню пользователя.
    await menu.openUserMenu();
    // Шаг 2: выбрать ссылку "Do not Sell or Share…".
    await menu.openCcpaLink();
    if (!menu.ccpaPage) throw new Error('Страница по ссылке CCPA не открылась');
    // 2.1: открывается страница /ccpa/DoNotSellMyPersonalInformation (путь из Expected results, точно).
    await menu.checkUrl(menu.ccpaPage, menu.buildPathPattern(data.ccpaPath), {}, expectedResult);
  }

  /**
   * Собирает регулярное выражение адреса с точным путём (с учётом регистра).
   * @param path Ожидаемый путь страницы.
   * @returns Регулярное выражение полного адреса: любой хост, точный путь, необязательные query и hash.
   */
  buildPathPattern(path: string): RegExp {
    const escaped = path.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    return new RegExp(`^https?://[^/]+${escaped}/?(?:[?#].*)?$`, 'u');
  }
}
