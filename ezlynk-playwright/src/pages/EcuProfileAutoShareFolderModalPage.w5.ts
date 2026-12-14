import type { Locator } from '@playwright/test';
import { ECU_PROFILE_AUTO_SHARE_FOLDER_MODAL as data } from '../testdata/ecuProfileAutoShareFolderModal.w5.js';
import { isRunName } from '../testdata/runData.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.js';

type AutoShareFolderModalFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAutoShareFolderModalFixtures.w5.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного текста элемента без учёта пробелов по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/** Корень первой Cal ID вкладки PUBLIC: статус Auto Share папки и окно "Auto Share Folder" (AA-900286-001). */
export class EcuProfileAutoShareFolderModalPage extends ProfileFolderCreationPage {
  /**
   * Находит кнопку статуса в столбце "Auto Share" у папки кейса.
   * @returns Локатор подписи переключателя автошары папки.
   */
  get folderAutoShareSwitch(): Locator {
    return this.getFolderRow(data.folderName).locator(
      'app-autoshare-folder-switch app-text-switch label',
    );
  }

  /**
   * Находит заголовок открытого модального окна.
   * @returns Локатор текста заголовка.
   */
  get modalTitle(): Locator {
    return this.modal.locator('app-modal-title .title');
  }

  /**
   * Находит радиокнопку модального окна по точному тексту.
   * @param text Текст радиокнопки.
   * @returns Локатор подписи радиокнопки.
   */
  getRadio(text: string): Locator {
    return this.modal.locator('app-radio .text').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку закрытия (X) модального окна.
   * @returns Локатор кнопки закрытия.
   */
  get modalCloseButton(): Locator {
    return this.modal.locator('app-modal-close-button');
  }

  /**
   * Удаляет из корня Cal ID папки кейса текущего прогона (только имена с меткой прогона).
   */
  async deleteRunFolders(): Promise<void> {
    const { folders = [] } = await this.openCalIdRoot();
    const count = folders.filter(
      (folder) =>
        folder.parentId === null && folder.name === data.folderName && isRunName(folder.name),
    ).length;
    for (let index = 0; index < count; index += 1) await this.deleteFolder(data.folderName);
  }

  /**
   * Выполняет Preconditions: вход техником A, корень первой Cal ID вкладки PUBLIC и новая папка кейса
   * со статусом Auto Share "OFF", созданная через "+ New" → "Create folder".
   */
  async prepareAutoShareFolder(): Promise<void> {
    await this.logIn();
    await this.deleteRunFolders();
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.folderName);
    await this.submitFolder();
    await this.waitFor(this.modal, 'detached');
    await this.checkText(this.folderAutoShareSwitch, data.autoShareOff);
  }

  /**
   * Выполняет Cleanup: закрывает окно "Auto Share Folder" крестиком без сохранения и удаляет папку кейса.
   */
  async cleanUpAutoShareFolder(): Promise<void> {
    if (this.page.isClosed()) return;
    if (await this.modalCloseButton.isVisible()) {
      await this.click(this.modalCloseButton);
      await this.waitFor(this.modal, 'detached');
    }
    await this.deleteRunFolders();
  }

  /**
   * Сценарий AA-900286-001: нажатие "OFF" у папки открывает окно "Auto Share Folder" с радиокнопками и "Done".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAutoShareFolderModal({
    autoShareFolderPage: page,
    expectedResult,
  }: AutoShareFolderModalFixtures): Promise<void> {
    // Шаг 1: нажать "OFF" в столбце "Auto Share" у папки кейса.
    await page.click(page.folderAutoShareSwitch);

    // Проверка 1.1: открывается модальное окно "Auto Share Folder".
    await page.checkText(page.modalTitle, data.modalTitle, data.expected.modalOpened);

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
