import { EcuProfilePublicDisablesDraftPage } from '../pages/EcuProfilePublicDisablesDraftPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_PUBLIC_DISABLES_DRAFT } from './ecuProfilePublicDisablesDraft.w5.js';

/**
 * Фикстура кейса AA-900420-001: вход техником A, скачанный ECM-файл, визард на шаге "6. Create as"
 * с "DRAFT PROFILE" и "Open in Editor" до теста; закрытие визарда и удаление файла после теста.
 */
export const test = defineTest.extend<{
  publicDisablesDraftPage: EcuProfilePublicDisablesDraftPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов бывает дольше минуты.
   */
  publicDisablesDraftPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_PUBLIC_DISABLES_DRAFT.testTimeoutMs);
    const publicDisablesDraftPage = new EcuProfilePublicDisablesDraftPage(page);
    let prepareError: unknown;
    try {
      await publicDisablesDraftPage.preparePublicDisablesDraftCase();
      await use(publicDisablesDraftPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => publicDisablesDraftPage.cleanUpPublicDisablesDraftCase(),
      ]);
    }
  },
});
