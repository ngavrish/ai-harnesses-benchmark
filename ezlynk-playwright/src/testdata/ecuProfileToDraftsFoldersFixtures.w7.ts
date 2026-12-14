import { EcuProfileToDraftsFoldersPage } from '../pages/EcuProfileToDraftsFoldersPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_TO_DRAFTS_FOLDERS as data } from './ecuProfileToDraftsFolders.w7.js';

/**
 * Фикстура кейса AA-900471-001: Preconditions до теста (вход техником A, свой нерасшаренный public-профиль,
 * две подпапки корня DRAFT, вкладка INFO профиля) и Cleanup после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{ toDraftsFoldersPage: EcuProfileToDraftsFoldersPage }>({
  /**
   * Готовит public-профиль и подпапки DRAFT; после теста закрывает окно без подтверждения и удаляет их.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: тайм-аут и номер повтора в именах профиля и папок.
   */
  toDraftsFoldersPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.runLabel.repeat = testInfo.repeatEachIndex;
    const toDraftsFoldersPage = new EcuProfileToDraftsFoldersPage(page);
    let prepareError: unknown;
    try {
      await toDraftsFoldersPage.prepareToDraftsFoldersCase();
      await use(toDraftsFoldersPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => toDraftsFoldersPage.cleanUpToDraftsFoldersCase(),
      ]);
    }
  },
});
