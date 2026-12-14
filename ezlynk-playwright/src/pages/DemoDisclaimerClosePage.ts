import { test, type Locator } from '@playwright/test';
import { DEMO_DISCLAIMER_CLOSE as data } from '../testdata/demoDisclaimerClose.js';
import { DEMO_LINK_DISCLAIMER as demo } from '../testdata/demoLinkDisclaimer.js';
import { DemoLinkDisclaimerPage } from './DemoLinkDisclaimerPage.js';

type DemoDisclaimerCloseFixtures = Parameters<
  Parameters<typeof import('../testdata/demoDisclaimerCloseFixtures.js').test>[2]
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
 * ECU Editor demo-профиля: закрытие дисклеймера кнопкой "Cancel" и крестиком.
 */
export class DemoDisclaimerClosePage extends DemoLinkDisclaimerPage {
  /**
   * Находит крестик в заголовке дисклеймера.
   * @returns Локатор крестика.
   */
  get disclaimerCloseCross(): Locator {
    return this.disclaimer.locator('.modal-header img');
  }

  /**
   * Строит шаблон страницы возврата: путь из параметра ecuProfileReturnUrl записанной ссылки, а без
   * параметра — список "ECU Profiles" вкладки PUBLIC; query страницы может быть любым.
   * @param editorUrl Записанная прямая ссылка на demo-профиль.
   * @returns Регулярное выражение адреса страницы возврата.
   */
  buildReturnPattern(editorUrl: string): RegExp {
    const url = new URL(editorUrl);
    const returnUrl = url.searchParams.get(data.returnUrlParam);
    const path = returnUrl ? new URL(returnUrl, url.origin).pathname : data.publicListPath;
    return new RegExp(`^${formatRegExpLiteral(url.origin + path)}/?([?#].*)?$`);
  }

  /**
   * Дожидается дисклеймера, открытого по прямой ссылке.
   */
  async waitForDisclaimer(): Promise<void> {
    await this.waitFor(this.disclaimer);
  }

  /**
   * Дожидается выхода из ECU Editor после закрытия дисклеймера.
   */
  async waitForEditorExit(): Promise<void> {
    await test.step(`Дождаться выхода из редактора [путь=${demo.editorPathPrefix}]`, () =>
      this.page.waitForURL((url) => !url.pathname.startsWith(demo.editorPathPrefix), {
        timeout: demo.openTimeoutMs,
      }));
  }

  /**
   * Выполняет шаг 4: закрывает дисклеймер крестиком.
   */
  async closeDisclaimerWithCross(): Promise<void> {
    await this.click(this.disclaimerCloseCross);
    await this.waitForEditorExit();
  }

  /**
   * Проверяет, что ECU Editor закрыт: дисклеймера нет, адрес вне редактора и совпадает с ожидаемым.
   * @param expected Ожидаемый адрес страницы.
   * @param expectedResult Пункт Expected results для названий шагов.
   */
  async checkEditorClosed(expected: string | RegExp, expectedResult: string): Promise<void> {
    await this.checkElementCount(this.disclaimer, 0, expectedResult);
    await this.checkUrl(
      this.page,
      new RegExp(formatRegExpLiteral(demo.editorPathPrefix)),
      { not: true },
      expectedResult,
    );
    await this.checkUrl(this.page, expected, {}, expectedResult);
  }

  /**
   * Сценарий AA-900753-001: прямая ссылка на demo-профиль, дисклеймер закрывается "Cancel" — открывается
   * страница возврата; ссылка снова, дисклеймер закрывается крестиком — открывается та же страница.
   * @param fixtures Подготовленная страница техника A и текст ожидаемого результата.
   */
  static async checkDemoDisclaimerClose({
    demoDisclaimerClosePage: demoPage,
    expectedResult,
  }: DemoDisclaimerCloseFixtures): Promise<void> {
    // Шаг 1: записанная прямая ссылка на demo-профиль.
    const record = await demoPage.openRecordedLink();
    await demoPage.waitForDisclaimer();
    // Шаг 2: "Cancel".
    await demoPage.closeDisclaimer();
    await demoPage.checkEditorClosed(demoPage.buildReturnPattern(record.url), data.expected.cancel);
    const cancelPageUrl = demoPage.page.url();
    // Шаг 3: записанная прямая ссылка снова.
    await demoPage.openRecordedLink();
    await demoPage.waitForDisclaimer();
    // Шаг 4: крестик.
    await demoPage.closeDisclaimerWithCross();
    await demoPage.checkElementCount(demoPage.disclaimer, 0, data.expected.cross);
    await demoPage.checkUrl(
      demoPage.page,
      new RegExp(formatRegExpLiteral(demo.editorPathPrefix)),
      { not: true },
      data.expected.cross,
    );
    await demoPage.checkUrl(demoPage.page, cancelPageUrl, {}, expectedResult);
  }
}
