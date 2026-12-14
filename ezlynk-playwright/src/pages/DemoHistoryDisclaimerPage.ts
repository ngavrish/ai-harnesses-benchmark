import { test } from '@playwright/test';
import { DEMO_HISTORY_DISCLAIMER as data } from '../testdata/demoHistoryDisclaimer.js';
import { DEMO_LINK_DISCLAIMER as demo } from '../testdata/demoLinkDisclaimer.js';
import { DemoLinkDisclaimerPage, type DemoRecord } from './DemoLinkDisclaimerPage.js';

type DemoHistoryDisclaimerFixtures = Parameters<
  Parameters<typeof import('../testdata/demoHistoryDisclaimerFixtures.js').test>[2]
>[0];

/** Запись истории браузера: идентификатор, адрес и заголовок страницы. */
export type HistoryEntry = { id: number; url: string; title: string };

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/**
 * История браузера вкладки техника A и переход из неё на demo-профиль. Страница chrome://history в
 * изолированном контексте автотестов недоступна, поэтому история читается из журнала переходов вкладки
 * (Chrome DevTools Protocol), а выбор записи — переход к этой записи истории.
 */
export class DemoHistoryDisclaimerPage extends DemoLinkDisclaimerPage {
  /**
   * Возвращает demo-профиль, записанный в Preconditions.
   * @returns Адрес страницы demo-профиля и время его создания.
   */
  readRecord(): DemoRecord {
    if (!this.record) throw new Error('Адрес demo-профиля не записан в Preconditions');
    return this.record;
  }

  /**
   * Выполняет шаг 1: открывает историю браузера вкладки, в которой создавался demo-профиль.
   * Перед этим проверяет, что с создания demo-профиля прошло меньше 48 часов.
   * @returns Записи истории браузера.
   */
  async openBrowserHistory(): Promise<HistoryEntry[]> {
    await this.checkBelow(
      Date.now() - this.readRecord().createdAt,
      data.lifetimeMs,
      'время от создания demo-профиля до шага 1, мс',
    );
    return test.step(`Открыть историю браузера [вкладка=${'ECU Profiles'}]`, async () => {
      const session = await this.page.context().newCDPSession(this.page);
      try {
        const history = await session.send('Page.getNavigationHistory');
        return history.entries.map(({ id, url, title }) => ({ id, url, title }));
      } finally {
        await session.detach();
      }
    });
  }

  /**
   * Выполняет шаг 2: выбирает запись истории браузера и дожидается открытия её страницы.
   * @param entry Выбранная запись истории.
   */
  async openHistoryEntry(entry: HistoryEntry): Promise<void> {
    await test.step(`Открыть запись истории браузера [адрес=${entry.url}, заголовок=${entry.title}]`, async () => {
      const session = await this.page.context().newCDPSession(this.page);
      try {
        await session.send('Page.navigateToHistoryEntry', { entryId: entry.id });
      } finally {
        await session.detach();
      }
      await this.page.waitForURL(entry.url, { timeout: data.openTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900750-001: в истории браузера есть запись страницы demo-профиля; переход по ней
   * показывает дисклеймер о демонстрационном использовании.
   * @param fixtures Подготовленная страница техника A и текст ожидаемого результата.
   */
  static async checkDemoHistoryDisclaimer({
    demoHistoryDisclaimerPage: demoPage,
    expectedResult,
  }: DemoHistoryDisclaimerFixtures): Promise<void> {
    const record = demoPage.readRecord();
    // Шаг 1: история браузера.
    const entries = await demoPage.openBrowserHistory();
    await demoPage.checkContains(
      entries.map(({ url }) => url),
      record.url,
      'адреса записей истории браузера',
      data.expected.historyEntry,
    );
    const entry = entries.find(({ url }) => url === record.url);
    if (!entry) throw new Error('Запись страницы demo-профиля не найдена в истории браузера');
    await demoPage.checkEqual(
      entry.title,
      data.historyTitle,
      'заголовок записи demo-профиля в истории браузера',
      data.expected.historyEntry,
    );
    // Шаг 2: выбор записи страницы demo-профиля.
    await demoPage.openHistoryEntry(entry);
    await demoPage.checkUrl(demoPage.page, record.url, {}, data.expected.disclaimer);
    await demoPage.checkVisibility(demoPage.disclaimer, data.expected.disclaimer);
    await demoPage.checkText(
      demoPage.disclaimerTitle,
      buildExactPattern(demo.disclaimer.title),
      data.expected.disclaimer,
    );
    await demoPage.checkTextContains(
      demoPage.disclaimerContent,
      demo.disclaimer.demoOnly,
      expectedResult,
    );
  }
}
