import { ECU_PROFILE_AUTO_SHARE_FOLDER_MODAL as modalData } from '../testdata/ecuProfileAutoShareFolderModal.js';
import { ECU_PROFILE_AUTO_SHARE_FOLDER_OFF as data } from '../testdata/ecuProfileAutoShareFolderOff.js';
import { ECU_PROFILE_TAB_COUNTERS as tabData } from '../testdata/ecuProfileTabCounters.js';
import {
  EcuProfileAutoShareFolderOnPage,
  type AutoShareFolderCaseData,
} from './EcuProfileAutoShareFolderOnPage.js';

type AutoShareFolderOffFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAutoShareFolderOffFixtures.js').test>[2]
>[0];

/**
 * Выключение автошары папки в окне "Auto Share Folder" и состояние подпапки (AA-900288-001).
 */
export class EcuProfileAutoShareFolderOffPage extends EcuProfileAutoShareFolderOnPage {
  /**
   * Возвращает данные кейса AA-900288-001 для подготовки и Cleanup.
   * @returns Данные кейса.
   */
  protected override get caseData(): AutoShareFolderCaseData {
    return data;
  }

  /**
   * Сохраняет выбор окна "Auto Share Folder" кнопкой "Done" и дожидается запроса PUT .../Generic.
   */
  async saveAutoShareFolder(): Promise<void> {
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname.toLowerCase() ===
          `${data.api.folder}/${this.caseFolderId}/${data.api.generic}`.toLowerCase(),
    );
    await this.click(this.getFooterButton(modalData.doneButton));
    const response = await saved;
    if (!response.ok()) throw new Error(`Автошара папки не сохранена: ${response.status()}`);
  }

  /**
   * Выполняет Preconditions: вход техником A, первая папка Cal ID вкладки "PUBLIC (N)", папка кейса
   * с включённой автошарой ("Auto share folder on" → "Done") и подпапка в ней с выключенной автошарой;
   * затем открывает окно "Auto Share Folder" папки.
   */
  override async prepareCase(): Promise<void> {
    const customersLoaded = this.waitForCustomerList();
    await this.logIn();
    await this.waitForCustomers(customersLoaded);
    await this.openTab(this.getSidebarLink(tabData.routes.public), 'public');
    await this.deleteCaseFolders(await this.openFirstCalId());
    await this.createFolderInRoot();
    const folderSwitch = this.getAutoShareSwitch(data.folderName);
    await this.click(folderSwitch);
    await this.click(this.getRadio(modalData.radioOn));
    await this.saveAutoShareFolder();
    await this.waitFor(this.modal, 'detached');
    await this.checkText(folderSwitch, data.statusOn);
    await this.openCaseFolder();
    await this.createSubfolder();
    await this.openPreparedCalId();
    await this.checkText(folderSwitch, data.statusOn);
    await this.click(folderSwitch);
    await this.waitFor(this.getRadio(modalData.radioOff));
  }

  /**
   * Сценарий AA-900288-001: "Auto share folder off" → "Done" выключает автошару только у папки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAutoShareFolderOff({
    autoShareFolderOffPage: page,
    expectedResult,
  }: AutoShareFolderOffFixtures): Promise<void> {
    // Шаг 1: нажать тоггл "Auto share folder off".
    const radioOff = page.getRadio(modalData.radioOff);
    await page.click(radioOff);

    // Проверка 1.1: тоггл отображает выключенное состояние.
    await page.checkClass(radioOff, data.checkedClass, data.expected.toggleOff);

    // Шаг 2: нажать "Done"; стенд сохраняет автошару папки запросом PUT .../Generic.
    await page.saveAutoShareFolder();

    // Проверка 2.1: модальное окно закрывается.
    await page.checkElementCount(page.modal, 0, data.expected.modalClosed);

    // Проверка 2.2: в строке папки отображается статус "NO".
    await page.checkText(
      page.getAutoShareSwitch(data.folderName),
      data.statusNo,
      data.expected.statusNo,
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
