import { EmployeeUserInformationPage } from '../pages/EmployeeUserInformationPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { EMPLOYEE_USER_INFORMATION as data } from './employeeUserInformation.js';

/**
 * Фикстура кейса AA-900824-001: до теста (Preconditions) готовит эмплои техника A, входит им и открывает
 * окно "USER INFORMATION"; после теста (Cleanup) возвращает исходные значения полей окна
 * и удаляет письма-приглашения кейса, если они отправлялись.
 */
export const test = defineTest.extend<{
  employeeUserInformationPage: EmployeeUserInformationPage;
}>({
  /**
   * Готовит окно "USER INFORMATION" эмплои, выполняет уборку и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на приглашение и письмо.
   */
  employeeUserInformationPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const userInformationPage = new EmployeeUserInformationPage(page);
    let prepareError: unknown;
    try {
      await userInformationPage.prepareCase();
      await use(userInformationPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => userInformationPage.cleanUpCase(),
      ]);
    }
  },
});
