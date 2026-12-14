import { EmployeeAccountSwitchPage } from '../pages/EmployeeAccountSwitchPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_ACCOUNT_SWITCH as data } from './employeeAccountSwitch.js';

/**
 * Фикстура кейса AA-900828-001: до теста (Preconditions) техник A во второй сессии приглашает пользователя
 * кейса, тот принимает приглашение, регистрирует собственный аккаунт техника и открывает "Customers" своего
 * аккаунта; после теста (Cleanup) выход из аккаунта, техник A удаляет своего эмплои и письма ему.
 */
export const test = defineTest.extend<{
  employeeAccountSwitchPage: EmployeeAccountSwitchPage;
}>({
  /**
   * Готовит пользователя кейса в собственном аккаунте и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса пользователя).
   */
  employeeAccountSwitchPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portal = new EmployeeAccountSwitchPage(page, data.readEnv('WEB_BASE_URL'));
    portal.browser = browser;
    portal.attempt = info.repeatEachIndex + info.retry * 100;
    try {
      await portal.prepareCase();
      await use(portal);
    } finally {
      await portal.cleanUpCase();
    }
  },
});
