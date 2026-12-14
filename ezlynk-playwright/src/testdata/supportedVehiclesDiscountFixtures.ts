import { SupportedVehiclesDiscountPage } from '../pages/SupportedVehiclesDiscountPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SUPPORTED_VEHICLES_DISCOUNT as data } from './supportedVehiclesDiscount.js';

/**
 * Фикстура кейса AA-901116-001: Preconditions до теста и Cleanup (загрузка исходного файла)
 * после него, в том числе после ошибки подготовки или проверки.
 */
export const test = defineTest.extend<{
  supportedVehiclesDiscountPage: SupportedVehiclesDiscountPage;
}>({
  /**
   * Готовит страницу "Supported Vehicles" администратора, файлы кейса и сессию техника A
   * на "Customers"; после теста загружает исходный файл и закрывает сессию техника.
   * @param fixtures — Браузерная страница администратора и браузер для второй сессии.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  supportedVehiclesDiscountPage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const discountPage = new SupportedVehiclesDiscountPage(page);
    let prepareError: unknown;
    try {
      await discountPage.prepareCase(browser);
      await use(discountPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => discountPage.restoreOriginalFile(),
        () => discountPage.closeTechnicianSession(),
      ]);
    }
  },
});
