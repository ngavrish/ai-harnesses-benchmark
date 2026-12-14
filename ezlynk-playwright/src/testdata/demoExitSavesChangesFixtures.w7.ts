import { DemoExitSavesChangesPage } from '../pages/DemoExitSavesChangesPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_EXIT_SAVES_CHANGES as data } from './demoExitSavesChanges.js';

/**
 * Фикстура кейса AA-900757-001: вход техником A, demo-профиль создан визардом "View demo", его адрес и
 * время создания записаны, дисклеймер создания закрыт "Cancel". Cleanup: исходное значение ячейки мапы
 * возвращено, выход из demo-профиля кнопкой "Exit".
 */
export const test = defineTest.extend<{
  demoExitSavesChangesPage: DemoExitSavesChangesPage;
}>({
  /**
   * Выполняет Preconditions и Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход, создание demo-профиля и два открытия редактора дольше минуты.
   */
  demoExitSavesChangesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const demoExitSavesChangesPage = new DemoExitSavesChangesPage(page);
    let prepareError: unknown;
    try {
      await demoExitSavesChangesPage.prepareCase();
      await use(demoExitSavesChangesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoExitSavesChangesPage.cleanUpCase(),
      ]);
    }
  },
});
