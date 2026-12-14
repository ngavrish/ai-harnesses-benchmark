import { ReparseLetsGoEditorAdmin } from '../pages/ReparseLetsGoEditorAdmin.w7.js';
import { ReparseLetsGoEditorPage } from '../pages/ReparseLetsGoEditorPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { REPARSE_LETS_GO_EDITOR as data } from './reparseLetsGoEditor.w7.js';

/**
 * Фикстура кейса AA-900681-001. Preconditions: администратор (отдельный контекст) создаёт свою default
 * ECM-конфигурацию и перепривязывает к ней Cal ID R672350BCA; техник A создаёт DRAFT-профиль profile_1 из
 * ECM-файла "AAT-REAL RAM 4MB" на этой конфигурации;
 * администратор заменяет конфигурацию файлом "<имя> replace.csv" по 5 шагам визарда; техник открывает
 * profile_1 в ECU Editor до окна с кнопкой "Let's go!".
 * Cleanup: закрыть ECU Editor и удалить копию, вернуть Cal ID исходной конфигурации, удалить свою.
 */
export const test = defineTest.extend<{
  reparseLetsGoEditorPage: ReparseLetsGoEditorPage;
}>({
  /**
   * Готовит данные кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Сведения о тесте: срок теста.
   */
  reparseLetsGoEditorPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const adminContext = await browser.newContext({ acceptDownloads: true });
    const admin = new ReparseLetsGoEditorAdmin(await adminContext.newPage(), browser);
    const casePage = new ReparseLetsGoEditorPage(page, admin);
    let prepareError: unknown;
    try {
      await admin.logIn();
      await admin.saveSourceFiles();
      await casePage.saveSourceBinary();
      await admin.createOwnConfiguration();
      await casePage.createProfileFromBinary();
      await admin.replaceOwnConfiguration();
      await casePage.openProfileInEditor();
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
          await admin.deleteOwnConfiguration();
        },
        () => adminContext.close(),
      ]);
    }
  },
});
