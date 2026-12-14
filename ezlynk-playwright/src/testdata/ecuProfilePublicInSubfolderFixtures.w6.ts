import { EcuProfilePublicInSubfolderPage } from '../pages/EcuProfilePublicInSubfolderPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_PUBLIC_IN_SUBFOLDER } from './ecuProfilePublicInSubfolder.w6.js';

/**
 * Фикстура кейса AA-900435-001: вход техником A, скачанный ECM-файл и открытая PUBLIC подпапка кейса
 * до теста; удаление созданного профиля, подпапки и скачанного файла после теста.
 */
export const test = defineTest.extend<{ publicInSubfolderPage: EcuProfilePublicInSubfolderPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов и удаление на стенде бывают дольше минуты.
   */
  publicInSubfolderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_PUBLIC_IN_SUBFOLDER.testTimeoutMs);
    const publicInSubfolderPage = new EcuProfilePublicInSubfolderPage(page);
    let prepareError: unknown;
    try {
      await publicInSubfolderPage.preparePublicInSubfolderCase();
      await use(publicInSubfolderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => publicInSubfolderPage.cleanUpPublicInSubfolderCase(),
      ]);
    }
  },
});
