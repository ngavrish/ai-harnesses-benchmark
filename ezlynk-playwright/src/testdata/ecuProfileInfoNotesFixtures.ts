import { EcuProfileInfoNotesPage } from '../pages/EcuProfileInfoNotesPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_INFO_NOTES as data } from './ecuProfileInfoNotes.js';

/**
 * Фикстура кейса AA-900334-001: Preconditions до теста (вход техником A, пустые поля INFO,
 * стартовая страница — INFO профиля) и Cleanup после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{
  infoNotesPage: EcuProfileInfoNotesPage;
}>({
  /**
   * Готовит стартовую страницу кейса; после теста очищает и сохраняет три поля INFO.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  infoNotesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const infoNotesPage = new EcuProfileInfoNotesPage(page);
    let prepareError: unknown;
    try {
      await infoNotesPage.prepareInfoNotesCase();
      await use(infoNotesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => infoNotesPage.clearAllFields(),
      ]);
    }
  },
});
