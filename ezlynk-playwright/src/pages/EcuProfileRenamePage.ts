import { test, type Locator, type Response } from '@playwright/test';
import { expect } from '../ui/failureEvidence.js';
import { ECU_PROFILE_RENAME as data } from '../testdata/ecuProfileRename.js';
import { EcuProfileCopiesDraftRootPage } from './EcuProfileCopiesDraftRootPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type RenameFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRenameFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Корень Cal ID F_SUPERDUTY_1112_67LCA на вкладке PUBLIC, вкладка "INFO" профиля, меню 3dot
 * и окно "RENAME PROFILE"; подготовка и уборка кейса AA-900485-001.
 */
export class EcuProfileRenamePage extends EcuProfileCopiesDraftRootPage {
  private loggedIn = false;

  /** Идентификатор собственного public-профиля кейса, созданного в Preconditions. */
  private caseProfileId: number | undefined;

  /**
   * Находит видимое содержимое окна "RENAME PROFILE": хост окна имеет нулевой размер.
   * @returns Локатор содержимого окна.
   */
  get renameModal(): Locator {
    return this.page.locator(`${data.renameModal} .modal-adaptive-content-holder`);
  }

  /**
   * Находит заголовок "RENAME PROFILE" окна переименования.
   * @returns Локатор заголовка окна.
   */
  get renameModalTitle(): Locator {
    return this.renameModal
      .locator('app-modal-title .title')
      .filter({ hasText: data.renameModalTitle });
  }

  /**
   * Находит поле "Name" окна "RENAME PROFILE".
   * @returns Локатор поля имени.
   */
  get renameNameInput(): Locator {
    return this.renameModal.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит кнопку "Save" окна "RENAME PROFILE".
   * @returns Локатор кнопки.
   */
  get renameSaveButton(): Locator {
    return this.getModalButton(data.renameModal, data.saveButton);
  }

  /**
   * Находит пункт "Rename" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get renameMenuItem(): Locator {
    return this.getMenuItem(data.renameOption);
  }

  /**
   * Находит кнопку 3dot на странице профиля (вкладка "INFO").
   * @returns Локатор иконки меню профиля.
   */
  get infoMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  }

  /**
   * Находит активный шаг визарда публикации.
   * @returns Локатор шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Возвращает идентификатор профиля кейса, созданного в Preconditions.
   * @returns Идентификатор профиля.
   */
  get targetProfileId(): number {
    return this.getKnownProfileId(this.caseProfileId, data.profileName);
  }

  /**
   * Находит кнопку подвала активного шага визарда публикации по тексту.
   * @param text Текст кнопки: Next или Publish.
   * @returns Локатор кнопки.
   */
  getPublishButton(text: string): Locator {
    return this.publishStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`, 'i') });
  }

  /**
   * Нажимает "Save" окна "RENAME PROFILE" и дожидается ответа стенда на сохранение имени.
   * @param id Идентификатор переименовываемого профиля.
   * @returns Ответ стенда на сохранение имени.
   */
  async saveRename(id: number): Promise<Response> {
    const path = data.api.buildRename(id);
    const saved = this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === 'PUT' && new URL(response.url()).pathname === path,
      data.apiTimeoutMs,
    );
    await this.click(this.renameSaveButton);
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'сохранение имени принято стендом');
    return response;
  }

  /**
   * Удаляет из корня Cal ID на вкладке PUBLIC или DRAFT профили кейса этого варианта (оба имени).
   * @param folder Вкладка раздела "ECU Profiles".
   */
  async deleteCaseProfilesFrom(folder: 'public' | 'draft'): Promise<void> {
    const names = [data.profileName, data.renamedName];
    let { profiles = [] } = await this.openFolder(folder);
    let leftover = profiles.find((profile) => names.includes(profile.name));
    let lastDeletedId: number | undefined;
    while (leftover) {
      if (leftover.id === lastDeletedId)
        throw new Error(`Профиль ${leftover.id} остался в ${folder} после удаления`);
      const row = this.getProfileRowById(leftover.id);
      await this.waitFor(row);
      await this.deleteProfileRow(row);
      lastDeletedId = leftover.id;
      ({ profiles = [] } = await this.openFolder(folder));
      leftover = profiles.find((profile) => names.includes(profile.name));
    }
  }

  /**
   * Публикует draft-профиль в корень Cal ID: 3dot вкладки "INFO" → "Publish" → "Next" → "Publish".
   * @param id Идентификатор draft-профиля.
   */
  async publishDraftProfile(id: number): Promise<void> {
    await this.openRoute(data.routes.buildInfo('draft', id));
    await this.click(this.infoMenuButton);
    await this.click(this.getMenuItem(data.publishOption));
    await this.click(this.getPublishButton(data.nextButton));
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.publishConfirmTitle,
    );
    const published = this.startRequestOutcomeWait(
      this.page,
      'POST',
      data.api.buildPublish(id),
      data.apiTimeoutMs,
    );
    await this.click(this.getPublishButton(data.publishOption));
    const response = await published();
    if (response) {
      await this.checkEqual(response.ok(), true, 'публикация профиля принята стендом');
      await this.checkUrl(this.page, data.routes.buildPublicInfoUrl(id));
      return;
    }
    // Шлюз стенда оборвал запрос без ответа: публикация доходит до конца на стенде, ждём профиль в PUBLIC.
    await test.step(`Дождаться публикации профиля после обрыва запроса [id=${id}]`, () =>
      expect(async () => {
        const { profiles = [] } = await this.openFolder('public');
        expect(profiles.some((profile) => profile.id === id)).toBe(true);
      }).toPass({ timeout: data.apiTimeoutMs }));
  }

  /**
   * Создаёт собственный public-профиль кейса: копия "AAT-REAL pub 5" без редактора в DRAFT
   * и её публикация в корень Cal ID.
   */
  async createCaseProfile(): Promise<void> {
    const template = findSeededProfile(data.templateProfileName);
    const templateId = this.getKnownProfileId(template?.id, data.templateProfileName);
    await this.openFolderAtRow('public', this.getProfileRowById(templateId));
    await this.openRowMenu(templateId);
    await this.selectCopyOption();
    await this.toggleOpenInEditorOff();
    await this.checkElementCount(this.checkedOpenInEditorIcon, 0);
    this.caseProfileId = await this.createCopy(data.profileName, templateId);
    await this.waitFor(this.createdModalTitle);
    await this.click(this.createdOkButton);
    await this.waitFor(this.infoModalContent, 'detached');
    await this.publishDraftProfile(this.targetProfileId);
  }

  /**
   * Выполняет Preconditions: вход техником A, удаление остатков кейса, создание собственного
   * public-профиля и открытие корня Cal ID на вкладке PUBLIC.
   */
  async prepareRenameCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.deleteCaseProfilesFrom('public');
    await this.deleteCaseProfilesFrom('draft');
    await this.createCaseProfile();
    await this.openFolder('public');
    await this.waitFor(this.getProfileRowById(this.targetProfileId));
  }

  /**
   * Выполняет Cleanup кейса: 3dot → "Rename" → исходное имя → "Save", если профиль переименован;
   * затем удаляет профиль подготовки и остатки кейса из PUBLIC и DRAFT.
   */
  async restoreAndDeleteCaseProfile(): Promise<void> {
    if (!this.loggedIn) return;
    if (this.caseProfileId !== undefined) {
      const { profiles = [] } = await this.openFolder('public');
      const profile = profiles.find((item) => item.id === this.caseProfileId);
      if (profile && profile.name !== data.profileName) {
        await this.openRowMenu(profile.id);
        await this.click(this.renameMenuItem);
        await this.fill(this.renameNameInput, data.profileName);
        await this.saveRename(profile.id);
        await this.waitFor(this.renameModal, 'detached');
        await this.checkText(
          this.getProfileNameLink(profile.id),
          formatExactText(data.profileName),
        );
      }
    }
    await this.deleteCaseProfilesFrom('public');
    await this.deleteCaseProfilesFrom('draft');
    this.caseProfileId = undefined;
  }

  /**
   * Сценарий AA-900485-001: "Rename" из 3dot строки таблицы сохраняет уникальное имя,
   * "Rename" из 3dot вкладки "INFO" принимает неизменённое имя.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRenameUniqueAndUnchanged({
    renamePage: page,
    expectedResult,
  }: RenameFixtures): Promise<void> {
    const { expected } = data;
    const id = page.targetProfileId;

    // Шаг 1: 3dot в строке профиля; 1.1: дропдаун с "Rename".
    await page.openRowMenu(id);
    await page.checkVisibility(page.renameMenuItem, expected.tableMenu);

    // Шаг 2: "Rename"; 2.1: окно "RENAME PROFILE", редактируемое поле с текущим именем.
    await page.click(page.renameMenuItem);
    await page.checkVisibility(page.renameModalTitle, expected.tableModal);
    await page.checkEditable(page.renameNameInput, {}, expected.tableModal);
    await page.checkValue(page.renameNameInput, data.profileName, expected.tableModal);

    // Шаг 3: новое имя; 3.1: поле содержит введённое уникальное имя.
    await page.fill(page.renameNameInput, data.renamedName);
    await page.checkValue(page.renameNameInput, data.renamedName, expected.nameEntered);

    // Шаг 4: "Save"; 4.1: окно закрыто, в таблице новое имя.
    await page.saveRename(id);
    await page.checkElementCount(page.renameModal, 0, expected.renamedInTable);
    await page.checkText(
      page.getProfileNameLink(id),
      formatExactText(data.renamedName),
      expected.renamedInTable,
    );

    // Шаг 5: имя профиля в таблице; 5.1: вкладка "INFO" переименованного профиля с новым именем.
    await page.click(page.getProfileNameLink(id));
    await page.checkUrl(page.page, data.routes.buildPublicInfoUrl(id), {}, expected.infoOpened);
    await page.checkText(page.activeProfileTab, data.infoTab, expected.infoOpened);
    await page.checkText(
      page.breadcrumbLast,
      formatExactText(data.renamedName),
      expected.infoOpened,
    );

    // Шаг 6: 3dot на вкладке "INFO"; 6.1: дропдаун с "Rename".
    await page.click(page.infoMenuButton);
    await page.checkVisibility(page.renameMenuItem, expected.infoMenu);

    // Шаг 7: "Rename"; 7.1: окно "RENAME PROFILE" с новым текущим именем.
    await page.click(page.renameMenuItem);
    await page.checkVisibility(page.renameModalTitle, expected.infoModal);
    await page.checkValue(page.renameNameInput, data.renamedName, expected.infoModal);

    // Шаг 8: "Save" без изменений; 8.1: окно закрыто, имя не изменилось.
    const response = await page.saveRename(id);
    await page.checkElementCount(page.renameModal, 0, expectedResult);
    await page.checkDeepEqual(
      response.request().postDataJSON(),
      { value: data.renamedName },
      'сохранено неизменённое имя',
      expectedResult,
    );
    await page.checkText(page.breadcrumbLast, formatExactText(data.renamedName), expectedResult);
  }
}
