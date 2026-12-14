import { type Locator } from '@playwright/test';
import { ECU_PROFILE_DELETE_SOURCE as data } from '../testdata/ecuProfileDeleteSource.w7.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  createInfoCopy,
  deleteOwnProfileById,
  findProfileIdByName,
  formatExactText,
  getModalButton,
  getNamedProfileRow,
  getProfileRowById,
  openProfileInfo,
  openSortedRootAtRow,
  readRowId,
  selectInfoOption,
  startResponseWait,
} from './deleteSourceSteps.js';
import { EcuProfileReplaceUploadRequiredPage } from './EcuProfileReplaceUploadRequiredPage.w7.js';

type DeleteSourceFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDeleteSourceFixtures.w7.js').test>[2]
>[0];

/**
 * Корень Cal ID F_SUPERDUTY_1112_67LCA техника A: удаление расшаренного технику B исходного профиля
 * через 3dot строки → "Delete" → окно "DELETE 1 ITEM"; подготовка и уборка кейса AA-900543-001.
 * Всё через UI: строки ищутся прокруткой таблицы с догрузкой порций, id — из test-id строк и ответов
 * стенда на действия приложения.
 */
export class EcuProfileDeleteSourcePage extends EcuProfileReplaceUploadRequiredPage {
  private signedIn = false;

  /** Идентификатор исходного профиля кейса. */
  private sourceId: number | undefined;

  /** Идентификатор копии техника A. */
  private ownerCopyId: number | undefined;

  /** Исходный профиль удалён сценарием. */
  private sourceDeleted = false;

  /**
   * Возвращает идентификатор исходного профиля кейса.
   * @returns Идентификатор профиля.
   */
  get source(): number {
    if (this.sourceId === undefined) throw new Error(`Профиль "${data.sourceName}" не создан`);
    return this.sourceId;
  }

  /**
   * Возвращает идентификатор копии техника A.
   * @returns Идентификатор копии.
   */
  get ownerCopy(): number {
    if (this.ownerCopyId === undefined) throw new Error(`Копия "${data.ownerCopyName}" не создана`);
    return this.ownerCopyId;
  }

  /**
   * Находит пункт "Delete" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get deleteMenuItem(): Locator {
    return this.getMenuItem(data.menu.delete);
  }

  /**
   * Находит заголовок окна "DELETE 1 ITEM".
   * @returns Локатор заголовка окна.
   */
  get deleteModalTitle(): Locator {
    return this.page.locator('app-delete-ecu-item-modal app-modal-title .title');
  }

  /**
   * Находит кнопку "Delete" окна "DELETE 1 ITEM".
   * @returns Локатор кнопки.
   */
  get deleteConfirmButton(): Locator {
    return getModalButton(this.page, 'app-delete-ecu-item-modal', data.menu.delete);
  }

  /**
   * Находит видимый шаг визарда публикации.
   * @returns Локатор активного шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит окно визарда "NEW SHARE".
   * @returns Локатор окна визарда.
   */
  get shareWizard(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard .modal-adaptive-content-holder');
  }

  /**
   * Находит отображаемый шаг визарда "NEW SHARE".
   * @returns Локатор текущего шага.
   */
  get shareStep(): Locator {
    return this.shareWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит строку профиля таблицы по id.
   * @param id Идентификатор профиля.
   * @returns Локатор строки.
   */
  getProfileRowById(id: number): Locator {
    return getProfileRowById(this.page, id);
  }

  /**
   * Находит id шаблона "AAT-REAL pub 5" по test-id его строки в таблице PUBLIC (сортировка по убыванию).
   * @returns Идентификатор шаблона.
   */
  async readTemplateId(): Promise<number> {
    const row = getNamedProfileRow(this.page, data.templateProfileName).first();
    await this.openFolderAtRow(row);
    return readRowId(this, row);
  }

  /**
   * Публикует профиль из DRAFT в корень Cal ID: INFO → 3dot → "Publish" → "Next" → "Publish".
   * @param id Идентификатор профиля.
   */
  async publishDraftProfile(id: number): Promise<void> {
    if (!(await openProfileInfo(this, 'draft', id)))
      throw new Error(`Профиль ${id} не открылся на вкладке DRAFT`);
    await selectInfoOption(this, data.menu.publish);
    const title = this.wizardStep.locator('app-modal-title .title');
    await this.checkText(title, data.stepTitles.publishFolder);
    await this.click(
      this.wizardStep.locator('app-button').filter({ hasText: formatExactText(data.buttons.next) }),
    );
    await this.checkText(title, data.stepTitles.publishConfirm);
    const published = startResponseWait(this.page, 'POST', data.api.buildPublish(id));
    await this.click(
      this.wizardStep
        .locator('app-button')
        .filter({ hasText: formatExactText(data.buttons.publish) }),
    );
    const response = await published();
    await this.checkEqual(response.ok(), true, `публикация профиля [статус=${response.status()}]`);
    // После Publish приложение само переходит на INFO public-профиля.
    await this.checkUrl(this.page, new RegExp(`/list/public/${data.calId}/profile/${id}/info`));
  }

  /**
   * Нажимает кнопку подвала визарда "NEW SHARE" и дожидается ответа стенда на следующий шаг.
   * @param text Текст кнопки.
   * @param method HTTP-метод запроса.
   * @param path Путь запроса.
   */
  async submitShareStep(text: string, method: string, path: string): Promise<void> {
    const loaded = startResponseWait(this.page, method, path);
    await this.waitFor(
      this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new'),
      'hidden',
    );
    await this.click(
      this.shareWizard
        .locator('app-modal-footer app-button:visible:not(.disabled)')
        .filter({ hasText: formatExactText(text) }),
    );
    const response = await loaded();
    await this.checkEqual(response.ok(), true, `шаг визарда NEW SHARE [${path}]`);
  }

  /**
   * Шарит исходный профиль технику B: INFO → 3dot → "Share with technician" → Email → "Next" →
   * Cal ID → "Next" → профиль отмечен → "Next" → "Add uses:" = 1 → "Share".
   */
  async submitRecipientShare(): Promise<void> {
    if (!(await openProfileInfo(this, 'public', this.source)))
      throw new Error(`Профиль ${this.source} не открылся на вкладке PUBLIC`);
    await selectInfoOption(this, data.menu.share);
    const suggested = startResponseWait(this.page, 'GET', data.api.technicianEmails);
    await this.fill(
      this.shareWizard.locator(`input[placeholder="${data.emailPlaceholder}"]`),
      data.recipientEmail,
      { sensitive: true },
    );
    await suggested();
    await this.submitShareStep(data.buttons.next, 'GET', data.api.availableCalIds);
    await this.click(
      this.shareStep.locator('li.state-choose-calId-item').filter({
        has: this.page.locator('.state-choose-calId-item__name', {
          hasText: formatExactText(data.calId),
        }),
      }),
    );
    await this.submitShareStep(data.buttons.next, 'POST', data.api.availableProfiles);
    // Визард открыт с INFO исходного профиля: профиль отмечен по умолчанию.
    const row = this.shareStep.locator(
      `li.ecu-profiles-and-folders-tree__row._ecu-profile[title="${data.sourceName}"]`,
    );
    await this.performAction(`Прокрутить список до строки [локатор=${row}]`, () =>
      row.scrollIntoViewIfNeeded(),
    );
    await this.checkClass(row, data.checkedClass);
    await this.submitShareStep(data.buttons.next, 'POST', data.api.uses);
    await this.fill(
      this.shareStep
        .locator('li.state-add-uses-item')
        .filter({
          has: this.page.locator('app-rate-label-name', { hasText: formatExactText(data.rateTag) }),
        })
        .locator('input[formcontrolname="usesToAdd"]'),
      data.addUses,
    );
    await this.submitShareStep(data.buttons.share, 'POST', data.api.share);
    await this.waitFor(this.shareWizard, 'detached');
  }

  /**
   * Preconditions техника A: вход, исходный public-профиль (Copy "AAT-REAL pub 5" → Publish),
   * его копия и шара технику B.
   */
  async prepareSource(): Promise<void> {
    await this.logIn();
    this.signedIn = true;
    const templateId = await this.readTemplateId();
    this.sourceId = await createInfoCopy(this, 'public', templateId, data.sourceName);
    await this.publishDraftProfile(this.sourceId);
    this.ownerCopyId = await createInfoCopy(this, 'public', this.sourceId, data.ownerCopyName);
    await this.submitRecipientShare();
  }

  /**
   * Открывает стартовую страницу кейса — таблицу корня Cal ID на PUBLIC со строкой источника.
   */
  async openStartPage(): Promise<void> {
    const row = this.getProfileRowById(this.source);
    if (!(await openSortedRootAtRow(this, 'public', row)))
      throw new Error(`Профиль "${data.sourceName}" не найден в корне Cal ID на PUBLIC`);
    await this.waitFor(row);
  }

  /**
   * Открывает меню 3dot строки профиля в таблице.
   * @param id Идентификатор профиля.
   */
  async openRowMenu(id: number): Promise<void> {
    const row = this.getProfileRowById(id);
    await this.waitFor(row);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
  }

  /**
   * Нажимает "Delete" окна "DELETE 1 ITEM" и дожидается ответа стенда на удаление.
   */
  async submitDeleteDialog(): Promise<void> {
    const deleted = startResponseWait(this.page, 'DELETE', data.api.deleteItems);
    await this.click(this.deleteConfirmButton);
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
    this.sourceDeleted = true;
  }

  /**
   * Выполняет Cleanup: удаляет копию техника A и источник, если тест упал до его удаления, —
   * только сущности этого прогона, по id через UI.
   */
  async deleteOwnProfiles(): Promise<void> {
    if (!this.signedIn) return;
    await cleanUpAll([
      async () => {
        if (this.sourceDeleted) return;
        const id = this.sourceId ?? (await findProfileIdByName(this, 'draft', data.sourceName));
        if (id !== undefined) await deleteOwnProfileById(this, id);
      },
      async () => {
        const id =
          this.ownerCopyId ?? (await findProfileIdByName(this, 'draft', data.ownerCopyName));
        if (id !== undefined) await deleteOwnProfileById(this, id);
      },
    ]);
    this.sourceId = undefined;
    this.ownerCopyId = undefined;
  }

  /**
   * Сценарий AA-900543-001: техник A удаляет расшаренный исходный профиль; копия владельца остаётся,
   * у техника B пропадают расшаренный профиль и его копия.
   * @param fixtures Стартовая страница техника A, сессия техника B и текст ожидаемого результата.
   */
  static async checkDeleteSourceKeepsOwnerCopy({
    deleteSourcePage: page,
    deleteSourceRecipient: recipient,
    expectedResult,
  }: DeleteSourceFixtures): Promise<void> {
    const { expected } = data;
    const sourceId = page.source;
    const ownerCopyId = page.ownerCopy;
    const { sharedId, copyId: recipientCopyId } = recipient.preparedIds;
    const sourceRow = page.getProfileRowById(sourceId);

    // Шаг 1: 3dot в строке источника; 1.1: дропдаун с опцией "Delete".
    await page.openRowMenu(sourceId);
    await page.checkVisibility(page.deleteMenuItem, expected.menu);

    // Шаг 2: "Delete"; 2.1: модальное окно "DELETE 1 ITEM".
    await page.click(page.deleteMenuItem);
    await page.checkVisibility(page.deleteModalTitle, expected.modal);
    await page.checkText(page.deleteModalTitle, data.deleteModalTitle, expected.modal);

    // Шаг 3: "Delete"; 3.1: окно закрыто, источника нет в таблице владельца.
    await page.submitDeleteDialog();
    await page.checkElementCount(page.deleteModalTitle, 0, expected.deleted);
    await page.checkElementCount(sourceRow, 0, expected.deleted);
    // Заново открытая таблица корня владельца: строки источника нет и после догрузки всех порций.
    await page.checkEqual(
      await openSortedRootAtRow(page, 'public', sourceRow),
      false,
      'исходный профиль найден прокруткой корня Cal ID владельца',
      expected.deleted,
    );

    // Шаг 4: записанная папка копии A (корень Cal ID на DRAFT); 4.1: копия там.
    const ownerCopyRow = page.getProfileRowById(ownerCopyId);
    await page.checkEqual(
      await openSortedRootAtRow(page, 'draft', ownerCopyRow),
      true,
      'копия владельца найдена прокруткой её папки',
      expected.ownerCopy,
    );
    await page.checkVisibility(ownerCopyRow, expected.ownerCopy);
    await page.checkAttribute(
      ownerCopyRow.locator('.profile-name-link'),
      'title',
      formatExactText(data.ownerCopyName),
      {},
      expected.ownerCopy,
    );

    // Шаг 5: техник B — корень Cal ID на PUBLIC; 5.1: расшаренного профиля нет.
    const sharedRow = recipient.getProfileRowById(sharedId);
    await recipient.checkEqual(
      await recipient.waitForRowGone('public', sharedRow),
      false,
      'расшаренный профиль найден прокруткой корня Cal ID получателя',
      expected.recipientShare,
    );
    await recipient.checkElementCount(sharedRow, 0, expected.recipientShare);

    // Шаг 5: записанная папка копии B (корень Cal ID на DRAFT); 5.2: копии тоже нет.
    const copyRow = recipient.getProfileRowById(recipientCopyId);
    await recipient.checkEqual(
      await recipient.waitForRowGone('draft', copyRow),
      false,
      'копия получателя найдена прокруткой её папки',
      expected.recipientCopy,
    );
    await recipient.checkElementCount(copyRow, 0, expectedResult);
  }
}
