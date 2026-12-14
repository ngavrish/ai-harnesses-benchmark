import { AdminConfigReplaceReparseAdmin } from '../pages/AdminConfigReplaceReparseAdmin.js';
import { AdminConfigReplaceReparsePage } from '../pages/AdminConfigReplaceReparsePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_CONFIG_REPLACE_REPARSE as data } from './adminConfigReplaceReparse.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900680-001. Preconditions: администратор (отдельный контекст) создаёт свою default
 * ECM-конфигурацию и перепривязывает к ней Cal ID R672350BCA; техник A делает DRAFT-копию profile_1;
 * администратор заменяет конфигурацию файлом "<имя> replace.csv" по 5 шагам визарда.
 * Cleanup: закрыть ECU Editor и удалить копию, вернуть Cal ID исходной конфигурации, удалить свою.
 */
export const test = defineTest.extend<{
  adminConfigReplaceReparsePage: AdminConfigReplaceReparsePage;
}>({
  /**
   * Готовит данные кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Сведения о тесте: срок теста.
   */
  adminConfigReplaceReparsePage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const adminContext = await browser.newContext({ acceptDownloads: true });
    const admin = new AdminConfigReplaceReparseAdmin(await adminContext.newPage(), browser);
    const casePage = new AdminConfigReplaceReparsePage(page, admin);
    let prepareError: unknown;
    try {
      await admin.logIn();
      await admin.saveSourceFiles();
      await admin.createOwnConfiguration();
      await casePage.createProfileCopy();
      await admin.replaceOwnConfiguration();
      await use(casePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => casePage.cleanUp(),
        async () => {
          await admin.restoreCalIdLink();
          await admin.deleteOwnConfigurations();
        },
        () => adminContext.close(),
      ]);
    }
  },
});
