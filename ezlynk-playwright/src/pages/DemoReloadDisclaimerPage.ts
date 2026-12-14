import { test } from '@playwright/test';
import { DEMO_LINK_DISCLAIMER as demo } from '../testdata/demoLinkDisclaimer.js';
import { DEMO_RELOAD_DISCLAIMER as data } from '../testdata/demoReloadDisclaimer.js';
import { DemoLinkDisclaimerPage } from './DemoLinkDisclaimerPage.js';

type DemoReloadDisclaimerFixtures = Parameters<
  Parameters<typeof import('../testdata/demoReloadDisclaimerFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/**
 * ECU Editor demo-профиля: дисклеймер, открытый по прямой ссылке, и обновление страницы без его закрытия.
 */
export class DemoReloadDisclaimerPage extends DemoLinkDisclaimerPage {
  /**
   * Выполняет шаг 2: обновляет страницу, не закрывая дисклеймер. Перед обновлением ставит метку в окне,
   * чтобы после него убедиться, что документ загружен заново.
   * @returns Есть ли метка в окне после обновления (false — страница перезагружена).
   */
  async performPageReload(): Promise<boolean> {
    return test.step(`Выполнить обновление страницы [адрес=${this.page.url()}]`, async () => {
      await this.page.evaluate((mark) => {
        (window as unknown as Record<string, boolean>)[mark] = true;
      }, data.windowMark);
      await this.page.reload({ timeout: data.reloadTimeoutMs });
      return this.page.evaluate(
        (mark) => (window as unknown as Record<string, boolean | undefined>)[mark] === true,
        data.windowMark,
      );
    });
  }

  /**
   * Проверяет дисклеймер demo-профиля: окно, заголовок "DISCLAIMER" и фразу о демонстрационном
   * использовании.
   * @param expected Пункт Expected results для названий шагов.
   * @param lastExpected Пункт для последней проверки (по умолчанию тот же).
   */
  async checkDisclaimer(expected: string, lastExpected: string = expected): Promise<void> {
    await this.checkVisibility(this.disclaimer, expected);
    await this.checkText(this.disclaimerTitle, buildExactPattern(demo.disclaimer.title), expected);
    await this.checkTextContains(this.disclaimerContent, demo.disclaimer.demoOnly, lastExpected);
  }

  /**
   * Сценарий AA-900751-001: прямая ссылка на demo-профиль показывает дисклеймер; после обновления
   * страницы без закрытия дисклеймер отображается снова.
   * @param fixtures Подготовленная страница техника A и текст ожидаемого результата.
   */
  static async checkDemoReloadDisclaimer({
    demoReloadDisclaimerPage: demoPage,
    expectedResult,
  }: DemoReloadDisclaimerFixtures): Promise<void> {
    // Шаг 1: записанная прямая ссылка, дисклеймер не закрывается.
    const record = await demoPage.openRecordedLink();
    await demoPage.checkUrl(demoPage.page, record.url, {}, data.expected.opened);
    await demoPage.checkDisclaimer(data.expected.opened);
    // Шаг 2: обновление страницы.
    const markKept = await demoPage.performPageReload();
    await demoPage.checkEqual(
      markKept,
      false,
      'метка окна до обновления сохранилась (страница не перезагружена)',
      data.expected.reloaded,
    );
    await demoPage.checkUrl(demoPage.page, record.url, {}, data.expected.reloaded);
    await demoPage.checkDisclaimer(data.expected.reloaded, expectedResult);
  }
}
