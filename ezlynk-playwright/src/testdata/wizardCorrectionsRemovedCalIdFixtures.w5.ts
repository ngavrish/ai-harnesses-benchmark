import { EcuProfileWizardCorrectionsPage } from '../pages/EcuProfileWizardCorrectionsPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { WIZARD_CORRECTIONS_REMOVED_CAL_ID } from './wizardCorrectionsRemovedCalId.w5.js';

/**
 * Фикстура кейса AA-901228-001: сессия администратора с копией конфигурации без Cal ID и вход техника A
 * со скачанным ECM-файлом до теста; закрытие визарда, возврат исходного файла и уборка файлов после теста.
 */
export const test = defineTest.extend<{
  wizardCorrectionsPage: EcuProfileWizardCorrectionsPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: каталог результатов и тайм-аут передачи файлов.
   */
  wizardCorrectionsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(WIZARD_CORRECTIONS_REMOVED_CAL_ID.testTimeoutMs);
    const wizardCorrectionsPage = new EcuProfileWizardCorrectionsPage(page);
    let prepareError: unknown;
    try {
      await wizardCorrectionsPage.prepareWizardCorrectionsCase(testInfo.outputDir);
      await use(wizardCorrectionsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => wizardCorrectionsPage.cleanUpWizardCorrectionsCase(),
      ]);
    }
  },
});
