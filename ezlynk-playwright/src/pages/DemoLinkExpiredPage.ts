import { test, type Locator } from '@playwright/test';
import { DEMO_LINK_EXPIRED as data } from '../testdata/demoLinkExpired.js';
import { DemoBinaryRequiredPage } from './DemoBinaryRequiredPage.js';

type DemoLinkExpiredFixtures = Parameters<
  Parameters<typeof import('../testdata/demoLinkExpiredFixtures.js').test>[2]
>[0];

/**
 * Экранирует спецсимволы регулярного выражения в тексте.
 * @param text Исходный текст.
 * @returns Текст, безопасный для вставки в регулярное выражение.
 */
function formatLiteralPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Страница "ECU EDITOR", открытая по прямой ссылке на demo ECU-профиль, и её плейсхолдер 404.
 */
export class DemoLinkExpiredPage extends DemoBinaryRequiredPage {
  /**
   * Находит блок плейсхолдера несуществующей страницы.
   * @returns Локатор блока с картинкой 404 и текстом.
   */
  get notFoundPlaceholder(): Locator {
    return this.page.locator('.not-found-page-error');
  }

  /**
   * Находит картинку "404" плейсхолдера.
   * @returns Локатор картинки.
   */
  get notFoundImage(): Locator {
    return this.notFoundPlaceholder.locator('img');
  }

  /**
   * Находит текст плейсхолдера.
   * @returns Локатор текста "Ooops, this page doesn't seem to exist".
   */
  get notFoundMessage(): Locator {
    return this.notFoundPlaceholder.locator('p');
  }

  /**
   * Открывает записанную прямую ссылку на demo-профиль и дожидается отрисовки страницы ECU EDITOR.
   */
  async openRecordedLink(): Promise<void> {
    await this.openRoute(data.recordedLink.path);
    // ECU Editor дорисовывает содержимое после загрузки страницы; под нагрузкой это до минуты.
    await test.step(`Дождаться содержимого ECU Editor [локатор=${this.notFoundPlaceholder}]`, () =>
      this.notFoundPlaceholder.waitFor({ state: 'visible', timeout: data.pageTimeoutMs }));
  }

  /**
   * Сценарий AA-900746-001: записанная не менее 48 часов назад прямая ссылка на demo-профиль
   * открывается во вкладке и показывает плейсхолдер с ошибкой 404.
   * @param fixtures Вкладка для ссылки и текст ожидаемого результата.
   */
  static async checkExpiredDemoLink({
    demoLinkExpiredSession: { linkPage: page },
    expectedResult,
  }: DemoLinkExpiredFixtures): Promise<void> {
    // Preconditions: ссылка записана не менее чем за 48 часов до шага 1.
    await page.checkMinimum(
      Date.now() - Date.parse(data.recordedLink.createdAt),
      data.minLinkAgeMs,
      'возраст записанной прямой ссылки на demo-профиль, мс',
    );

    // Шаг 1: открыть записанную прямую ссылку.
    await page.openRecordedLink();
    await page.checkUrl(
      page.page,
      new RegExp(`^${formatLiteralPattern(`${data.baseUrl}${data.recordedLink.path}`)}$`),
    );
    await page.checkTitle(page.page, data.editorTitle);
    await page.checkVisibility(page.notFoundImage, data.expected.placeholder);
    await page.checkAttribute(
      page.notFoundImage,
      'src',
      data.notFoundImage,
      {},
      data.expected.placeholder,
    );
    await page.checkText(
      page.notFoundMessage,
      new RegExp(`^\\s*${formatLiteralPattern(data.notFoundText)}\\s*$`),
      expectedResult,
    );
  }
}
