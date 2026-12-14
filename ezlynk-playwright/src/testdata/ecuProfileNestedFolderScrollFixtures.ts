import { EcuProfileNestedFolderScrollPage } from '../pages/EcuProfileNestedFolderScrollPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_NESTED_FOLDER_SCROLL } from './ecuProfileNestedFolderScroll.js';

/**
 * Фикстура кейса AA-900327-001: вход техником A, наполнение папки "AAT-REAL pub 5" подпапками и
 * опубликованными копиями профиля, уменьшенное окно до теста; удаление созданных записей после теста.
 */
export const test = defineTest.extend<{ scrollPage: EcuProfileNestedFolderScrollPage }>({
  /**
   * Выполняет Preconditions кейса и уборку созданных данных даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена, подготовка дольше стандартного тайм-аута.
   */
  scrollPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_NESTED_FOLDER_SCROLL.testTimeoutMs);
    ECU_PROFILE_NESTED_FOLDER_SCROLL.runLabel.repeat = testInfo.repeatEachIndex;
    const scrollPage = new EcuProfileNestedFolderScrollPage(page);
    let prepareError: unknown;
    try {
      await scrollPage.prepareScrollCase();
      await use(scrollPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => scrollPage.deleteCaseItems(ECU_PROFILE_NESTED_FOLDER_SCROLL.runPattern),
      ]);
    }
  },
});
