import { ReleaseNotesScrollPage } from '../pages/ReleaseNotesScrollPage.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { RELEASE_NOTES_SCROLL as data } from './releaseNotesScroll.js';

/**
 * Фикстура кейса AA-901253-001: Preconditions до теста. Данные кейс не меняет,
 * поэтому Cleanup не требуется.
 */
export const test = defineTest.extend<{ releaseNotesScrollPage: ReleaseNotesScrollPage }>({
  /**
   * Входит администратором, открывает раздел "Release Notes (What's New)" и фиксирует
   * порядок записей списка до прокрутки.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  releaseNotesScrollPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const scrollPage = new ReleaseNotesScrollPage(page);
    await scrollPage.prepareCase();
    await use(scrollPage);
  },
});
