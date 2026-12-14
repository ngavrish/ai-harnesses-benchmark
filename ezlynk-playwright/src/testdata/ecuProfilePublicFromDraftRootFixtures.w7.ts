import { EcuProfilePublicFromDraftRootPage } from '../pages/EcuProfilePublicFromDraftRootPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_PUBLIC_FROM_DRAFT_ROOT } from './ecuProfilePublicFromDraftRoot.w7.js';

/**
 * Фикстура кейса AA-900436-001: вход техником A, скачанный ECM-файл и открытый корень DRAFT Cal ID
 * до теста; удаление созданного профиля и скачанного файла после теста.
 */
export const test = defineTest.extend<{
  publicFromDraftRootPage: EcuProfilePublicFromDraftRootPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов и удаление на стенде бывают дольше минуты.
   */
  publicFromDraftRootPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_PUBLIC_FROM_DRAFT_ROOT.testTimeoutMs);
    const publicFromDraftRootPage = new EcuProfilePublicFromDraftRootPage(page);
    let prepareError: unknown;
    try {
      await publicFromDraftRootPage.preparePublicFromDraftRootCase();
      await use(publicFromDraftRootPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => publicFromDraftRootPage.cleanUpPublicFromDraftRootCase(),
      ]);
    }
  },
});
