import { EcuProfileCanEditLinesAddDeletePage } from '../pages/EcuProfileCanEditLinesAddDeletePage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_EDIT_LINES_ADD_DELETE as data } from './ecuProfileCanEditLinesAddDelete.w7.js';

/**
 * Фикстура кейса AA-900406-001: вход техником A, копия профиля с CAN-командой и окно "EDIT COMMAND LINES"
 * до теста; закрытие окна без сохранения, удаление команды и копии профиля после теста.
 */
export const test = defineTest.extend<{
  canEditLinesAddDeletePage: EcuProfileCanEditLinesAddDeletePage;
}>({
  /**
   * Готовит окно "EDIT COMMAND LINES" и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: стенд медленный, тайм-аут увеличен.
   */
  canEditLinesAddDeletePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const editLinesPage = new EcuProfileCanEditLinesAddDeletePage(page);
    let prepareError: unknown;
    try {
      await editLinesPage.prepareCanEditLinesAddDeleteCase();
      await use(editLinesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => editLinesPage.closeEditLinesModal(),
        () => editLinesPage.removeCaseCommands(),
        () => editLinesPage.deleteCaseProfile(),
      ]);
    }
  },
});
