import { EcuProfileSettingsPage } from '../pages/EcuProfileSettingsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_SETTINGS } from './ecuProfileSettings.js';

/**
 * Фикстура кейса AA-900698-001: вход техником A, собственный draft-профиль и страница "ECU Profiles"
 * до теста; закрытие ECU Editor и удаление draft-профиля этого прогона после теста.
 */
export const test = defineTest.extend<{ profileSettingsPage: EcuProfileSettingsPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: редактор открывается четыре раза, это дольше минуты.
   */
  profileSettingsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_SETTINGS.testTimeoutMs);
    const profileSettingsPage = new EcuProfileSettingsPage(page);
    let prepareError: unknown;
    try {
      await profileSettingsPage.prepareCase();
      await use(profileSettingsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => profileSettingsPage.cleanUpCase(),
      ]);
    }
  },
});
