import { EcuProfileCopyMapEditsPage } from '../pages/EcuProfileCopyMapEditsPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_COPY_MAP_EDITS } from './ecuProfileCopyMapEdits.w7.js';

/**
 * Фикстура кейса AA-900760-001: вход техником A, собственный draft-профиль и страница
 * "ECU Profiles" до теста; закрытие ECU Editor, удаление копии и draft-профиля этого прогона после теста.
 */
export const test = defineTest.extend<{ copyMapEditsPage: EcuProfileCopyMapEditsPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: редактор открывается трижды, это бывает дольше нескольких минут.
   */
  copyMapEditsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_COPY_MAP_EDITS.testTimeoutMs);
    const copyMapEditsPage = new EcuProfileCopyMapEditsPage(page);
    let prepareError: unknown;
    try {
      await copyMapEditsPage.prepareCase();
      await use(copyMapEditsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => copyMapEditsPage.cleanUpCase(),
      ]);
    }
  },
});
