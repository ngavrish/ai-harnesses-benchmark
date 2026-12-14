import { SharedRateSettingsModalPage } from '../pages/SharedRateSettingsModalPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900850-001: вход техником A, "Sharing To Techs" → запись техника B → Cal ID
 * F_SUPERDUTY_1112_67LCA (стартовая страница кейса — экран отдельной шары). Cleanup: окно
 * "RATE SETTINGS", если оно осталось открытым, закрывается кнопкой Cancel без сохранения.
 */
export const test = defineTest.extend<{
  sharedRateSettingsModalPage: SharedRateSettingsModalPage;
}>({
  /**
   * Готовит экран отдельной шары, выполняет тест и закрывает окно "RATE SETTINGS" без сохранения.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  sharedRateSettingsModalPage: async ({ page }, use) => {
    const sharedRateSettingsModalPage = new SharedRateSettingsModalPage(page);
    let prepareError: unknown;
    try {
      await sharedRateSettingsModalPage.prepareCase();
      await sharedRateSettingsModalPage.openSharingToTechsWithList();
      await sharedRateSettingsModalPage.openTechnicianShares();
      await sharedRateSettingsModalPage.waitForCalIdCell();
      await sharedRateSettingsModalPage.openCalIdShare();
      await sharedRateSettingsModalPage.waitForRateRow();
      await use(sharedRateSettingsModalPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => sharedRateSettingsModalPage.closeRateSettingsWithoutSaving(),
      ]);
    }
  },
});
