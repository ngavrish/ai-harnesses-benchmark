import { expect, test, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMAND as data } from '../testdata/ecuProfileCanCommand.w5.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w8-1.js';

/** Прокрутка колёсиком над последней строкой ленивого списка. */
const LAZY_WHEEL_PX = 2000;
/** Сколько порций списка догружать прокруткой в поисках строки. */
const MAX_LIST_PORTIONS = 10;
/** Сколько ждать новой порции строк после прокрутки. */
const LIST_PORTION_TIMEOUT_MS = 12000;
/** Сколько раз прокручивать список, если следующая порция не пришла. */
const LIST_SCROLL_ATTEMPTS = 3;
/** Сколько раз открывать папку заново, если строка не догрузилась. */
const FOLDER_OPEN_ATTEMPTS = 2;
/** Сколько ждать загрузки страницы стенда и ответа на удаление. */
const APP_LOAD_TIMEOUT_MS = 120000;

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Общие элементы вкладки "CAN COMMANDS" ECU-профиля и списка папки Cal ID: только действия
 * пользователя в UI (поиск своей строки прокруткой, удаление своего профиля по id через INFO).
 */
export class EcuProfileCanCommandBasePage extends EcuProfileBinaryDownloadPage {
  /**
   * Находит строку профиля в списке папки Cal ID по точному имени.
   * @param name Имя ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит модальное окно копирования профиля.
   * @returns Локатор поля "ECU Profile name" окна Copy.
   */
  get copyNameInput(): Locator {
    return this.page.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Open in editor" окна копирования.
   * @returns Локатор чекбокса.
   */
  get openInEditorCheckbox(): Locator {
    return this.page.locator('app-check-box.open-in-editor');
  }

  /**
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента модального окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит содержимое окна "PROFILE CREATED".
   * @returns Локатор содержимого информационного окна.
   */
  get infoModalContent(): Locator {
    return this.page.locator('app-info-modal .app-modal__content');
  }

  /**
   * Находит активную вкладку профиля.
   * @returns Локатор активной вкладки.
   */
  get activeProfileTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит вкладку "CAN COMMANDS" профиля.
   * @returns Локатор ссылки вкладки.
   */
  get canCommandsTab(): Locator {
    return this.page.locator('a.tab[href$="/can-commands"]');
  }

  /**
   * Находит кнопку "Accept" окна "Disclaimer" вкладки CAN-команд.
   * @returns Локатор кнопки Accept.
   */
  get disclaimerAcceptButton(): Locator {
    return this.getModalButton('app-disclaimer-modal', 'Accept');
  }

  /**
   * Находит кнопку "+ Add command".
   * @returns Локатор кнопки добавления CAN-команды.
   */
  get addCommandButton(): Locator {
    return this.page.locator('app-button-icon.add-command-button');
  }

  /**
   * Находит визард создания CAN-команды.
   * @returns Локатор компонента визарда.
   */
  get commandWizard(): Locator {
    return this.page.locator('app-add-command-modal');
  }

  /**
   * Находит видимый шаг визарда.
   * @returns Локатор активного шага.
   */
  get activeWizardStep(): Locator {
    return this.commandWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get activeStepTitle(): Locator {
    return this.activeWizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку видимого шага визарда по тексту.
   * @param text Текст кнопки ("Next", "Save").
   * @returns Локатор кнопки шага.
   */
  getStepButton(text: string): Locator {
    return this.activeWizardStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит поле ячейки строки команды на шаге "2. Add command".
   * @param column Порядковый номер колонки значения (0 — Arb id).
   * @returns Локатор поля ввода ячейки.
   */
  getLineInput(column: number): Locator {
    return this.activeWizardStep
      .locator('.line')
      .filter({
        has: this.page.locator('.line-number-cell', {
          hasText: formatExactText(data.command.lineNumber),
        }),
      })
      .locator('.line-value-cell app-hex-input input')
      .nth(column);
  }

  /**
   * Догружает порции списка папки прокруткой колёсиком над последней строкой, как пользователь,
   * пока строка не появится: записи других прогонов могут вытеснить её из первой порции.
   * @param locator Строка списка или элемент внутри неё.
   */
  async scrollToListRow(locator: Locator): Promise<void> {
    const rows = this.page.locator('app-table-body-row');
    const firstRow = rows.first();
    const rendered = firstRow.waitFor({ timeout: APP_LOAD_TIMEOUT_MS });
    const settled = rendered.catch(() => undefined);
    await test.step(`Дождаться строк списка [тайм-аут=${APP_LOAD_TIMEOUT_MS}]`, () => settled);
    for (let portion = 0; portion < MAX_LIST_PORTIONS; portion += 1) {
      if ((await locator.count()) > 0) return;
      const shown = await rows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= LIST_SCROLL_ATTEMPTS && !grown; attempt += 1) {
        await this.hover(rows.last());
        await test.step(`Прокрутить список [строк=${shown}, попытка=${attempt}]`, () =>
          this.page.mouse.wheel(0, LAZY_WHEEL_PX));
        const grew = expect(rows).not.toHaveCount(shown, { timeout: LIST_PORTION_TIMEOUT_MS });
        grown = await grew.then(() => true).catch(() => false);
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает папку Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля.
   * Если строка не догрузилась (порция оборвалась), папка открывается заново.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param row Строка профиля.
   */
  async openFolderAtRow(folder: 'public' | 'draft', row: Locator): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    for (let attempt = 1; attempt <= FOLDER_OPEN_ATTEMPTS; attempt += 1) {
      await this.openRoute(`${route}?sortBy=name&sortDir=desc`);
      await this.scrollToListRow(row);
      if ((await row.count()) > 0) return;
    }
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на
   * вкладках PUBLIC и DRAFT папки Cal ID; если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    const menuButton = this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const route of [data.routes.publicFolder, data.routes.draftFolder]) {
      const path = `${route}/profile/${id}/info`;
      await this.openRoute(path);
      const timeout = APP_LOAD_TIMEOUT_MS;
      const shown = menuButton.waitFor({ timeout }).then(() => true);
      const missing = this.page.waitForURL(/\/wp\/notFound/, { timeout }).then(() => false);
      const found = Promise.race([shown, missing]).catch(() => false);
      shown.catch(() => undefined);
      missing.catch(() => undefined);
      const isFound = await test.step(`Дождаться INFO профиля [путь=${path}]`, () => found);
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(this.getMenuItem('Delete'));
      const deleted = this.page.waitForResponse(
        (response) =>
          response.request().method() === 'DELETE' &&
          new URL(response.url()).pathname === data.api.deleteItems,
        { timeout: APP_LOAD_TIMEOUT_MS },
      );
      deleted.catch(() => undefined);
      await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
      const response = await test.step(`Дождаться удаления профиля [id=${id}]`, () => deleted);
      await this.checkEqual(response.ok(), true, `удаление профиля ${id} принято стендом`);
      return;
    }
  }

  /**
   * Принимает окно "Disclaimer", если оно появилось перед вкладкой CAN-команд.
   */
  async confirmDisclaimerIfShown(): Promise<void> {
    await this.waitFor(this.disclaimerAcceptButton.or(this.addCommandButton));
    if (await this.disclaimerAcceptButton.isVisible()) {
      await this.click(this.disclaimerAcceptButton);
      await this.waitFor(this.addCommandButton);
    }
    await this.checkUrl(this.page, /\/can-commands/);
  }

  /**
   * Закрывает визард создания CAN-команды без сохранения, если он остался открыт.
   */
  async closeWizardIfOpen(): Promise<void> {
    if (!(await this.activeWizardStep.count())) return;
    await this.click(this.activeWizardStep.locator('app-modal-close-button'));
    await this.waitFor(this.commandWizard, 'detached');
  }
}
