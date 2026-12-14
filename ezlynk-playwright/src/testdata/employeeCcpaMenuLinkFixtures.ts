import { EmployeeCcpaMenuLinkPage } from '../pages/EmployeeCcpaMenuLinkPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_CCPA_MENU_LINK as data } from './employeeCcpaMenuLink.js';

/**
 * Фикстура кейса AA-901121-001: до теста (Preconditions) техник A приглашает эмплои кейса, эмплои завершает
 * регистрацию по письму, входит и открывает портал "Technician" в аккаунте эмплои; после теста (Cleanup)
 * закрывает меню пользователя, выходит и удаляет своего эмплои и письма ему.
 */
export const test = defineTest.extend<{
  employeeCcpaMenuLinkPage: EmployeeCcpaMenuLinkPage;
}>({
  /**
   * Готовит страницу кейса и выполняет Cleanup даже при ошибке теста.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса эмплои).
   */
  employeeCcpaMenuLinkPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employee = new EmployeeCcpaMenuLinkPage(page, data.readEnv('WEB_BASE_URL'));
    employee.browser = browser;
    employee.attempt = info.repeatEachIndex + info.retry * 100;
    try {
      // Preconditions: эмплои вошёл и находится на стартовой странице портала "Technician" (без выхода).
      await employee.prepareEmployeeSession();
      await use(employee);
    } finally {
      await employee.cleanUpCase();
    }
  },
});
