import { EcuProfileNewButtonPage } from '../pages/EcuProfileNewButtonPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_NEW_BUTTON } from './ecuProfileNewButton.js';

/**
 * Фикстура кейса AA-900262-001: вход техником A, вкладка "ECU Profiles" (PUBLIC) с записанными
 * "Cal ID" и "Applicable Vehicles" папки F_SUPERDUTY_1112_67LCA; после теста закрывает визард
 * создания профиля без создания, данные стенда не меняются.
 */
export const test = defineTest.extend<{ newButtonPage: EcuProfileNewButtonPage }>({
  /**
   * Готовит вкладку PUBLIC, после теста закрывает визард и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход ждёт список клиентов до 180 с.
   */
  newButtonPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_NEW_BUTTON.testTimeoutMs);
    const newButtonPage = new EcuProfileNewButtonPage(page);
    let prepareError: unknown;
    try {
      await newButtonPage.prepareCase();
      await use(newButtonPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => newButtonPage.closeWizard(),
      ]);
    }
  },
});
