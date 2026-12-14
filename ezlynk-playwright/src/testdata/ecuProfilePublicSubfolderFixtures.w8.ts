import { EcuProfilePublicSubfolderPage } from '../pages/EcuProfilePublicSubfolderPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_PUBLIC_SUBFOLDER } from './ecuProfilePublicSubfolder.w8.js';

/**
 * Фикстура кейса AA-900441-001: вход техником A, скачанный ECM-файл и открытая PUBLIC подпапка кейса
 * до теста; удаление созданного профиля, подпапки и скачанного файла после теста.
 */
export const test = defineTest.extend<{ publicSubfolderPage: EcuProfilePublicSubfolderPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов и удаление на стенде бывают дольше минуты.
   */
  publicSubfolderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_PUBLIC_SUBFOLDER.testTimeoutMs);
    const publicSubfolderPage = new EcuProfilePublicSubfolderPage(page);
    let prepareError: unknown;
    try {
      await publicSubfolderPage.preparePublicSubfolderCase();
      await use(publicSubfolderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => publicSubfolderPage.cleanUpPublicSubfolderCase(),
      ]);
    }
  },
});
