import { EcuProfileCanCommandFieldsEditPage } from '../pages/EcuProfileCanCommandFieldsEditPage.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMAND_FIELDS_EDIT as data } from './ecuProfileCanCommandFieldsEdit.w6-1.js';

/**
 * Фикстура кейса AA-900399-001: вход техником A, копия профиля с CAN-командой и её страница до теста;
 * удаление CAN-команды и копии профиля после теста.
 */
export const test = defineTest.extend<{
  canCommandFieldsEditPage: EcuProfileCanCommandFieldsEditPage;
}>({
  /**
   * Готовит страницу CAN-команды и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута: подготовка и Cleanup идут через медленный веб стенда.
   */
  canCommandFieldsEditPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const fieldsEditPage = new EcuProfileCanCommandFieldsEditPage(page);
    let prepareError: unknown;
    try {
      await fieldsEditPage.prepareFieldsEditCase();
      await use(fieldsEditPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => fieldsEditPage.removeCaseCommand(),
        () => fieldsEditPage.deleteOwnProfileById(),
      ]);
    }
  },
});
