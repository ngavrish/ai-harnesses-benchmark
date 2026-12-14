import { EmployeeReloginPage } from '../pages/EmployeeReloginPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_RELOGIN as data } from './employeeRelogin.js';

/**
 * Фикстура кейса AA-900016-001: до теста (Preconditions) готовит техника кейса и его эмплои,
 * принявшего приглашение, выбирает эмплои портал техника и выходит с сохранением cookie SignHistory;
 * после теста (Cleanup) закрывает меню 9dot, выходит из аккаунта и удаляет письма кейса.
 */
export const test = defineTest.extend<{
  employeeReloginPage: EmployeeReloginPage;
}>({
  /**
   * Готовит страницу входа эмплои кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письма.
   */
  employeeReloginPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const reloginPage = new EmployeeReloginPage(page, data.readEnv('WEB_BASE_URL'));
    reloginPage.repeat = info.repeatEachIndex + info.retry * 100;
    try {
      await reloginPage.prepareCase();
      await use(reloginPage);
    } finally {
      await reloginPage.cleanUpCase();
    }
  },
});
