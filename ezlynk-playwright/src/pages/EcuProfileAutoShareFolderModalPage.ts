import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_AUTO_SHARE_FOLDER_MODAL as data } from '../testdata/ecuProfileAutoShareFolderModal.js';
import { ECU_PROFILE_BINARY_DOWNLOAD as loginData } from '../testdata/ecuProfileBinaryDownload.js';
import { ECU_PROFILE_TAB_COUNTERS as tabData } from '../testdata/ecuProfileTabCounters.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileCalIdCreateFolderPage } from './EcuProfileCalIdCreateFolderPage.js';

type AutoShareFolderModalFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAutoShareFolderModalFixtures.js').test>[2]
>[0];

/** Список корня папки Cal ID из ответа API портала. */
type FolderListBody = Awaited<ReturnType<EcuProfileCalIdCreateFolderPage['openFirstCalId']>>;

/**
 * Формирует регулярное выражение точного текста элемента.
 * @param text Ожидаемый текст.
 * @returns Шаблон текста без учёта пробелов по краям.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Папка кейса в первой папке Cal ID вкладки PUBLIC и окно "Auto Share Folder" (AA-900286-001). */
export class EcuProfileAutoShareFolderModalPage extends EcuProfileCalIdCreateFolderPage {
  /**
   * Находит переключатель столбца "Auto Share" в строке папки кейса.
   * @returns Локатор подписи статуса папки.
   */
  get folderAutoShareSwitch(): Locator {
    return this.getFolderRow(data.folderName).locator(
      'app-autoshare-folder-switch app-text-switch label',
    );
  }

  /**
   * Находит заголовок открытого модального окна.
   * @returns Локатор заголовка.
   */
  get modalTitle(): Locator {
    return this.modal.locator('app-modal-title .title');
  }

  /**
   * Находит радиокнопку модального окна "Auto Share Folder" по подписи.
   * @param text Подпись радиокнопки.
   * @returns Локатор подписи радиокнопки.
   */
  getRadio(text: string): Locator {
    return this.modal.locator('app-radio .text').filter({ hasText: formatExactText(text) });
  }

  /**
   * Выполняет вход техником A и выбирает портал TECHNICIAN. Загрузка формы входа и выбора портала
   * на стенде бывает дольше минуты, поэтому ожидания увеличены.
   */
  override async logIn(): Promise<void> {
    const { baseUrl, email, password } = loginData.credentials;
    const timeout = data.slowLoginTimeoutMs;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout, waitUntil: 'domcontentloaded' });
      await this.page.locator('input[name="email"]').waitFor({ timeout });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout });
    });
    if (!this.page.url().includes(loginData.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await test.step(`Дождаться выбора портала [путь=${loginData.routes.onboarding}]`, async () => {
      await this.page.locator('a[href*="play.google.com"]').first().waitFor({ timeout });
    });
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${loginData.routes.onboarding}]`, async () => {
      // Транзитный "/" после "Access now" не считается выходом: ждём /wp/ без onboarding.
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(loginData.routes.onboarding),
        { timeout, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Удаляет из корня открытой папки Cal ID папки кейса текущего прогона (метка прогона, isRunName).
   * @param list Список корня папки из ответа API.
   */
  override async deleteCaseFolders(list: FolderListBody): Promise<void> {
    const names = (list.folders ?? [])
      .filter((folder) => (folder.parentId ?? null) === null)
      .map((folder) => folder.name)
      .filter(
        (name): name is string =>
          typeof name === 'string' && name.startsWith(data.caseFolderName) && isRunName(name),
      );
    for (const name of names) await this.deleteFolder(name);
  }

  /**
   * Создаёт папку кейса через "+ New" → "Create folder" (поле "Folder name", кнопка "Create").
   */
  async createCaseFolder(): Promise<void> {
    await this.click(this.newButton);
    await this.click(this.createFolderOption);
    await this.waitFor(this.folderNameInput);
    await this.fill(this.folderNameInput, data.folderName);
    await this.submitFolder();
    await this.waitFor(this.modal, 'detached');
    await this.waitFor(this.folderAutoShareSwitch);
  }

  /**
   * Выполняет Preconditions: вход техником A, первая папка Cal ID вкладки "PUBLIC (N)", папка кейса
   * со статусом Auto Share "OFF".
   */
  override async prepareCase(): Promise<void> {
    const customersLoaded = this.waitForCustomerList();
    await this.logIn();
    await this.waitForCustomers(customersLoaded);
    await this.openTab(this.getSidebarLink(tabData.routes.public), 'public');
    await this.deleteCaseFolders(await this.openFirstCalId());
    await this.createCaseFolder();
    await this.checkText(this.folderAutoShareSwitch, data.statusOff);
  }

  /**
   * Выполняет Cleanup: закрывает окно "Auto Share Folder" без сохранения ("Cancel") и удаляет папку
   * кейса через 3dot → "Delete".
   */
  override async cleanUp(): Promise<void> {
    if (this.page.isClosed()) return;
    const cancel = this.modal
      .locator('app-modal-footer app-button')
      .filter({ hasText: formatExactText(data.cancelButton) });
    if (await cancel.isVisible()) {
      await this.click(cancel);
      await this.waitFor(this.modal, 'detached');
    }
    await super.cleanUp();
  }

  /**
   * Сценарий AA-900286-001: нажатие "OFF" у папки открывает окно "Auto Share Folder" с радиокнопками
   * включения и выключения автошары и кнопкой "Done".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAutoShareFolderModal({
    autoShareFolderModalPage: page,
    expectedResult,
  }: AutoShareFolderModalFixtures): Promise<void> {
    // Шаг 1: нажать "OFF" в столбце "Auto Share" у папки кейса.
    await page.click(page.folderAutoShareSwitch);

    // Проверка 1.1: открывается модальное окно "Auto Share Folder".
    await page.checkText(
      page.modalTitle,
      formatExactText(data.modalTitle),
      data.expected.modalOpened,
    );

    // Проверка 1.2: радиокнопки "Auto share folder on"/"off" и кнопка "Done".
    await page.checkVisibility(
      [
        page.getRadio(data.radioOn),
        page.getRadio(data.radioOff),
        page.getFooterButton(data.doneButton),
      ],
      expectedResult,
    );
  }
}
