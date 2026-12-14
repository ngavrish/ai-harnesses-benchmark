import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_AUTO_SHARE_FOLDER_MODAL as modalData } from '../testdata/ecuProfileAutoShareFolderModal.js';
import { ECU_PROFILE_AUTO_SHARE_FOLDER_ON as data } from '../testdata/ecuProfileAutoShareFolderOn.js';
import { ECU_PROFILE_TAB_COUNTERS as tabData } from '../testdata/ecuProfileTabCounters.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileAutoShareFolderModalPage } from './EcuProfileAutoShareFolderModalPage.js';

type AutoShareFolderOnFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAutoShareFolderOnFixtures.js').test>[2]
>[0];

/** Список корня папки Cal ID из ответа API портала. */
/** Данные кейса с папкой и подпапкой, которые использует подготовка и Cleanup. */
export type AutoShareFolderCaseData = Pick<
  typeof data,
  'caseFolderName' | 'folderName' | 'subfolderName' | 'statusOff' | 'createButton' | 'api'
>;

type FolderListBody = Awaited<ReturnType<EcuProfileAutoShareFolderModalPage['openFirstCalId']>>;

/**
 * Включение автошары папки в окне "Auto Share Folder" и состояние подпапки (AA-900287-001).
 */
export class EcuProfileAutoShareFolderOnPage extends EcuProfileAutoShareFolderModalPage {
  protected folderId?: string;
  protected subfolderStatusBefore?: string;

  /**
   * Возвращает данные кейса: имена папки и подпапки, статусы и API. Наследники подставляют свои данные.
   * @returns Данные кейса AA-900287-001.
   */
  protected get caseData(): AutoShareFolderCaseData {
    return data;
  }

  /**
   * Находит подпись статуса столбца "Auto Share" в строке папки.
   * @param name Имя папки.
   * @returns Локатор подписи статуса.
   */
  getAutoShareSwitch(name: string): Locator {
    return this.getFolderRow(name).locator('app-autoshare-folder-switch app-text-switch label');
  }

  /**
   * Находит ссылку на папку в таблице по имени.
   * @param name Имя папки.
   * @returns Локатор ссылки.
   */
  getFolderLink(name: string): Locator {
    return this.getFolderRow(name).locator('.profile-name-link');
  }

  /**
   * Возвращает id папки кейса, полученный при её создании.
   * @returns Id папки.
   */
  get caseFolderId(): string {
    if (!this.folderId) throw new Error('Папка кейса не создана: подготовка не выполнена');
    return this.folderId;
  }

  /**
   * Удаляет из корня открытой папки Cal ID папки кейса текущего прогона (метка прогона, isRunName);
   * подпапка удаляется вместе с папкой.
   * @param list Список корня папки из ответа API.
   */
  override async deleteCaseFolders(list: FolderListBody): Promise<void> {
    const names = (list.folders ?? [])
      .filter((folder) => (folder.parentId ?? null) === null)
      .map((folder) => folder.name)
      .filter(
        (name): name is string =>
          typeof name === 'string' &&
          name.startsWith(this.caseData.caseFolderName) &&
          isRunName(name),
      );
    for (const name of names) await this.deleteFolder(name);
  }

  /**
   * Открывает "+ New" → "Create folder" и вводит имя папки в поле "Folder name".
   * @param name Имя создаваемой папки.
   */
  async fillNewFolder(name: string): Promise<void> {
    await this.click(this.newButton);
    await this.click(this.createFolderOption);
    await this.waitFor(this.folderNameInput);
    await this.fill(this.folderNameInput, name);
  }

  /**
   * Создаёт папку кейса в корне Cal ID и запоминает её id из обновлённого списка.
   */
  async createFolderInRoot(): Promise<void> {
    const { folderName, statusOff } = this.caseData;
    await this.fillNewFolder(folderName);
    const list = await this.submitFolder();
    await this.waitFor(this.modal, 'detached');
    const folder = (list.folders ?? []).find((item) => item.name === folderName);
    if (folder?.id === undefined || folder.id === null)
      throw new Error(`Нет id папки ${folderName} в списке Cal ID`);
    this.folderId = String(folder.id as string | number);
    await this.checkText(this.getAutoShareSwitch(folderName), statusOff);
  }

  /**
   * Открывает папку кейса кликом по названию и дожидается её содержимого.
   */
  async openCaseFolder(): Promise<void> {
    const folderId = this.caseFolderId;
    const listed = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).searchParams.get('folderId') === folderId,
      { timeout: modalData.slowLoginTimeoutMs },
    );
    await this.click(this.getFolderLink(this.caseData.folderName));
    await test.step(`Дождаться содержимого папки кейса [id=${folderId}]`, async () => {
      const response = await listed;
      if (!response.ok()) throw new Error(`Папка ${folderId} не загрузилась: ${response.status()}`);
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith(tabData.routes.public) &&
          url.pathname.endsWith(`/folder/${folderId}`),
      );
      await this.visibleSpinner.waitFor({ state: 'detached' });
      await this.newButton.waitFor();
    });
  }

  /**
   * Создаёт подпапку кейса внутри открытой папки и запоминает её статус "Auto Share".
   */
  async createSubfolder(): Promise<void> {
    const { subfolderName, api, createButton, statusOff } = this.caseData;
    await this.fillNewFolder(subfolderName);
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.toLowerCase() === api.folder.toLowerCase(),
    );
    await this.click(this.getFooterButton(createButton));
    const response = await created;
    if (!response.ok()) throw new Error(`Подпапка не создана: ${response.status()}`);
    await this.waitFor(this.modal, 'detached');
    const status = this.getAutoShareSwitch(subfolderName);
    await this.checkText(status, statusOff);
    this.subfolderStatusBefore = ((await status.textContent()) ?? '').trim();
  }

  /**
   * Выполняет Preconditions: вход техником A, первая папка Cal ID вкладки "PUBLIC (N)", папка кейса и
   * подпапка в ней с выключенной автошарой; затем открывает окно "Auto Share Folder" папки.
   */
  override async prepareCase(): Promise<void> {
    const customersLoaded = this.waitForCustomerList();
    await this.logIn();
    await this.waitForCustomers(customersLoaded);
    await this.openTab(this.getSidebarLink(tabData.routes.public), 'public');
    await this.deleteCaseFolders(await this.openFirstCalId());
    await this.createFolderInRoot();
    await this.openCaseFolder();
    await this.createSubfolder();
    await this.openPreparedCalId();
    await this.checkText(this.getAutoShareSwitch(data.folderName), data.statusOff);
    await this.click(this.getAutoShareSwitch(data.folderName));
    await this.waitFor(this.getRadio(modalData.radioOn));
  }

  /**
   * Сценарий AA-900287-001: "Auto share folder on" → "Done" включает автошару только у папки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAutoShareFolderOn({
    autoShareFolderOnPage: page,
    expectedResult,
  }: AutoShareFolderOnFixtures): Promise<void> {
    // Шаг 1: нажать тоггл "Auto share folder on".
    const radioOn = page.getRadio(modalData.radioOn);
    await page.click(radioOn);

    // Проверка 1.1: тоггл отображает включённое состояние.
    await page.checkClass(radioOn, data.checkedClass, data.expected.toggleOn);

    // Шаг 2: нажать "Done"; стенд сохраняет автошару папки запросом PUT .../Generic.
    const folderId = page.caseFolderId;
    const saved = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname.toLowerCase() ===
          `${data.api.folder}/${folderId}/${data.api.generic}`.toLowerCase(),
    );
    await page.click(page.getFooterButton(modalData.doneButton));
    await saved;

    // Проверка 2.1: модальное окно закрывается.
    await page.checkElementCount(page.modal, 0, data.expected.modalClosed);

    // Проверка 2.2: в строке папки отображается статус "YES".
    await page.checkText(
      page.getAutoShareSwitch(data.folderName),
      data.statusYes,
      data.expected.statusYes,
    );

    // Проверка 2.3: статус "Auto Share" подпапки внутри папки не изменился.
    const before = page.subfolderStatusBefore;
    if (before === undefined) throw new Error('Статус подпапки не записан при подготовке');
    await page.openCaseFolder();
    await page.checkText(
      page.getAutoShareSwitch(data.subfolderName),
      new RegExp(`^\\s*${before}\\s*$`),
      expectedResult,
    );
  }
}
