import { test, type Locator } from '@playwright/test';
import { DEMO_DISCLAIMER_TWO_TABS as data } from '../testdata/demoDisclaimerTwoTabs.js';
import { DEMO_LINK_DISCLAIMER as demo } from '../testdata/demoLinkDisclaimer.js';
import { DemoLinkDisclaimerPage } from './DemoLinkDisclaimerPage.js';

type DemoDisclaimerTwoTabsFixtures = Parameters<
  Parameters<typeof import('../testdata/demoDisclaimerTwoTabsFixtures.js').test>[2]
>[0];

/**
 * Экранирует спецсимволы регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст, безопасный для вставки в RegExp.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Страница "ECU EDITOR" demo-профиля с окном "DISCLAIMER", открытая в двух вкладках одного сеанса техника.
 */
export class DemoDisclaimerTwoTabsPage extends DemoLinkDisclaimerPage {
  /** Вторая вкладка с тем же адресом ECU Editor. */
  secondTab: DemoDisclaimerTwoTabsPage | undefined;

  /**
   * Находит крестик в заголовке дисклеймера.
   * @returns Локатор крестика.
   */
  get disclaimerCloseCross(): Locator {
    return this.disclaimer.locator('.modal-header img');
  }

  /**
   * Выполняет Preconditions: demo-профиль создан визардом "View demo" (дисклеймер создания закрыт "Cancel"),
   * затем записанный адрес ECU Editor открыт в первой и во второй вкладке; обе показывают "DISCLAIMER".
   */
  async prepareTwoTabs(): Promise<void> {
    await this.prepareCase();
    const record = await this.openRecordedLink();
    await this.waitFor(this.disclaimer);
    const secondPage = await test.step(`Открыть новую вкладку [адрес=${record.url}]`, () =>
      this.page.context().newPage());
    const secondTab = new DemoDisclaimerTwoTabsPage(secondPage);
    this.secondTab = secondTab;
    await secondTab.goto(secondPage, record.url);
    await secondTab.waitFor(secondTab.disclaimer);
    await secondTab.waitFor(secondTab.disclaimerCloseCross);
  }

  /**
   * Читает путь страницы возврата из параметра ecuProfileReturnUrl текущего адреса вкладки.
   * @returns Декодированный путь страницы возврата.
   */
  readReturnPath(): string {
    const returnPath = new URL(this.page.url()).searchParams.get(data.returnUrlParam);
    if (!returnPath) {
      throw new Error(`В адресе ${this.page.url()} нет параметра ${data.returnUrlParam}`);
    }
    return returnPath;
  }

  /**
   * Строит шаблон адреса страницы возврата: origin, путь из ecuProfileReturnUrl и необязательный query,
   * который дописывает список (сортировка и фильтры).
   * @param returnPath Декодированный путь страницы возврата.
   * @returns Регулярное выражение адреса.
   */
  buildReturnUrlPattern(returnPath: string): RegExp {
    const url = new URL(returnPath, new URL(this.page.url()).origin);
    return new RegExp(`^${formatRegExpLiteral(url.origin + url.pathname)}/?(?:[?#].*)?$`);
  }

  /**
   * Делает вкладку активной перед действием в ней.
   */
  async focusTab(): Promise<void> {
    await test.step(`Открыть вкладку браузера [адрес=${this.page.url()}]`, () =>
      this.page.bringToFront());
  }

  /**
   * Выполняет шаг 2: закрывает дисклеймер крестиком и дожидается выхода из ECU Editor.
   */
  async closeDisclaimerWithCross(): Promise<void> {
    await this.click(this.disclaimerCloseCross);
    await test.step(`Дождаться выхода из редактора [путь=${demo.editorPathPrefix}]`, () =>
      this.page.waitForURL((url) => !url.pathname.startsWith(demo.editorPathPrefix), {
        timeout: demo.openTimeoutMs,
      }));
  }

  /**
   * Закрывает вторую вкладку, если она открыта.
   */
  async closeSecondTab(): Promise<void> {
    const secondTab = this.secondTab;
    this.secondTab = undefined;
    if (secondTab && !secondTab.page.isClosed()) await secondTab.page.close();
  }

  /**
   * Проверяет, что окно "DISCLAIMER" и ECU Editor закрыты, а вкладка открыла страницу возврата.
   * @param returnPath Декодированный путь из ecuProfileReturnUrl.
   * @param expectedResult Пункт Expected results.
   * @param finalExpectedResult Текст итогового шага теста для последней проверки.
   */
  async checkReturned(
    returnPath: string,
    expectedResult: string,
    finalExpectedResult = expectedResult,
  ): Promise<void> {
    await this.checkElementCount(this.disclaimer, 0, expectedResult);
    await this.checkUrl(
      this.page,
      new RegExp(formatRegExpLiteral(demo.editorPathPrefix)),
      { not: true },
      expectedResult,
    );
    await this.checkUrl(this.page, this.buildReturnUrlPattern(returnPath), {}, finalExpectedResult);
  }

  /**
   * Сценарий AA-900457-001: "Cancel" в первой вкладке и крестик во второй закрывают окно "DISCLAIMER" и
   * страницу demo-профиля и открывают страницу из ecuProfileReturnUrl.
   * @param fixtures Подготовленная первая вкладка и текст ожидаемого результата.
   */
  static async checkDisclaimerReturnsInTwoTabs({
    demoDisclaimerTwoTabsPage: firstTab,
    expectedResult,
  }: DemoDisclaimerTwoTabsFixtures): Promise<void> {
    const secondTab = firstTab.secondTab;
    if (!secondTab) throw new Error('Вторая вкладка ECU Editor не открыта');

    // Шаг 1: "Cancel" в первой вкладке.
    const firstReturnPath = firstTab.readReturnPath();
    await firstTab.focusTab();
    await firstTab.closeDisclaimer();
    await firstTab.checkReturned(firstReturnPath, data.expected.cancel);

    // Шаг 2: крестик во второй вкладке.
    const secondReturnPath = secondTab.readReturnPath();
    await secondTab.focusTab();
    await secondTab.closeDisclaimerWithCross();
    await secondTab.checkReturned(secondReturnPath, data.expected.cross, expectedResult);
  }
}
