import { EcuProfileNewCreateProfilePage } from '../pages/EcuProfileNewCreateProfilePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_ADD_WIZARD_PREFILL } from './ecuProfileAddWizardPrefill.js';

/**
 * Фикстура кейса AA-900273-001: вход техником A и открытая первая папка Cal ID вкладки PUBLIC;
 * после теста закрывает визард создания профиля крестиком без создания профиля.
 */
export const test = defineTest.extend<{ newCreateProfilePage: EcuProfileNewCreateProfilePage }>({
  /**
   * Готовит страницу папки Cal ID, после теста закрывает визард и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход ждёт список клиентов до 180 с.
   */
  newCreateProfilePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_ADD_WIZARD_PREFILL.testTimeoutMs);
    const newCreateProfilePage = new EcuProfileNewCreateProfilePage(page);
    let prepareError: unknown;
    try {
      await newCreateProfilePage.prepareCase();
      await use(newCreateProfilePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => newCreateProfilePage.closeWizard(),
      ]);
    }
  },
});
