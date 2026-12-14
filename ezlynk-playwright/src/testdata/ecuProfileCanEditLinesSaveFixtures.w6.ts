import { EcuProfileCanEditLinesSavePage } from '../pages/EcuProfileCanEditLinesSavePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_EDIT_LINES_SAVE as data } from './ecuProfileCanEditLinesSave.w6.js';

/**
 * Фикстура кейса AA-900404-001: вход техником A, копия профиля с CAN-командой и окно "EDIT COMMAND LINES" до теста;
 * закрытие окна без сохранения, удаление CAN-команды и копии профиля после теста.
 */
export const test = defineTest.extend<{
  canEditLinesSavePage: EcuProfileCanEditLinesSavePage;
}>({
  /**
   * Готовит окно "EDIT COMMAND LINES" и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута: подготовка и Cleanup идут через медленный веб стенда.
   */
  canEditLinesSavePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const editLinesPage = new EcuProfileCanEditLinesSavePage(page);
    let prepareError: unknown;
    try {
      await editLinesPage.prepareEditLinesSaveCase();
      await use(editLinesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => editLinesPage.removeEditLinesCommand(),
        () => editLinesPage.deleteOwnProfileById(),
      ]);
    }
  },
});
