import { expect, test, type Locator, type Page } from '@playwright/test';
import { ECU_PROFILE_DELETE_SOURCE as data } from '../testdata/ecuProfileDeleteSource.js';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileNewSharePage } from './EcuProfileNewSharePage.w2.js';
import { EcuProfileRenamePage } from './EcuProfileRenamePage.js';

type DeleteSourceFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDeleteSourceFixtures.js').test>[2]
>[0];

type ListedProfile = { id: number; name: string };

/**
 * Корень Cal ID F_SUPERDUTY_1112_67LCA техника A: удаление расшаренного технику B исходного профиля
 * через 3dot строки → "Delete" → окно "DELETE 1 ITEM"; подготовка и уборка кейса AA-900543-001.
 */
export class EcuProfileDeleteSourcePage extends EcuProfileRenamePage {
  /** Визард "NEW SHARE" в той же сессии техника A. */
  readonly sharer: EcuProfileNewSharePage;

  private signedIn = false;

  /** Идентификатор исходного профиля кейса. */
  private sourceId: number | undefined;

  /** Идентификатор копии техника A. */
  private ownerCopyId: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page);
    this.sharer = new EcuProfileNewSharePage(page, repeatIndex);
  }

  /**
   * Возвращает идентификатор исходного профиля кейса.
   * @returns Идентификатор профиля.
   */
  get source(): number {
    return this.getKnownProfileId(this.sourceId, data.sourceName);
  }

  /**
   * Возвращает идентификатор копии техника A.
   * @returns Идентификатор копии.
   */
  get ownerCopy(): number {
    return this.getKnownProfileId(this.ownerCopyId, data.ownerCopyName);
  }

  /**
   * Находит пункт "Delete" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get deleteMenuItem(): Locator {
    return this.getMenuItem(data.deleteOption);
  }

  /**
   * Находит кнопку "Delete" окна "DELETE 1 ITEM".
   * @returns Локатор кнопки.
   */
  get deleteConfirmButton(): Locator {
    return this.getModalButton('app-delete-ecu-item-modal', data.deleteOption);
  }

  /**
   * Читает полный список корня Cal ID из API стенда, минуя пагинацию таблицы.
   * @param kind Вкладка раздела "ECU Profiles".
   * @returns Профили корня Cal ID.
   */
  async readRootProfiles(kind: 'public' | 'draft'): Promise<ListedProfile[]> {
    const body = (await this.fetchStandJson(data.api.buildFullList(kind))) as {
      profiles?: ListedProfile[];
    };
    return body.profiles ?? [];
  }

  /**
   * Создаёт копию профиля из 3dot вкладки "INFO": "Copy" → снять "Open in editor" → имя → "Create".
   * @param kind Вкладка профиля-источника.
   * @param sourceId Идентификатор копируемого профиля.
   * @param name Имя копии.
   * @returns Идентификатор копии (стенд кладёт её в DRAFT).
   */
  async createInfoCopy(kind: 'public' | 'draft', sourceId: number, name: string): Promise<number> {
    await this.openRoute(data.routes.buildInfo(kind, sourceId));
    await this.click(this.infoMenuButton);
    await this.selectCopyOption();
    await this.toggleOpenInEditorOff();
    await this.checkElementCount(this.checkedOpenInEditorIcon, 0);
    await this.fill(this.copyModalNameInput, name);
    await this.checkValue(this.copyModalNameInput, name);
    const created = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copyProfile,
      { timeout: data.copyTimeoutMs },
    );
    created.catch(() => undefined);
    await this.click(this.getModalButton('app-copy-ecu-profile-modal', 'Create'));
    // Стенд иногда отвечает на копирование дольше минуты или показывает "REQUEST NOT COMPLETED",
    // но копия всё равно создаётся: ждём ответа или информационного окна, затем ищем копию по имени.
    const infoTitle = this.infoModalContent.locator('app-modal-title .title');
    await test.step(`Дождаться результата копирования [профиль=${name}]`, () =>
      Promise.race([
        created.then(
          () => undefined,
          () => undefined,
        ),
        infoTitle
          .first()
          .waitFor({ timeout: data.copyTimeoutMs })
          .catch(() => undefined),
      ]));
    await this.waitFor(infoTitle.first());
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
    return this.waitForDraftProfile(name);
  }

  /**
   * Дожидается профиля с именем в корне Cal ID на вкладке DRAFT (по полному списку API).
   * @param name Имя профиля.
   * @returns Идентификатор профиля.
   */
  async waitForDraftProfile(name: string): Promise<number> {
    let id: number | undefined;
    await test.step(`Дождаться профиля на вкладке DRAFT [профиль=${name}]`, () =>
      expect(async () => {
        id = (await this.readRootProfiles('draft')).find((profile) => profile.name === name)?.id;
        expect(id, `профиль "${name}" в DRAFT`).toBeDefined();
      }).toPass({ timeout: data.copyTimeoutMs, intervals: data.recipientPollMs }));
    return this.getKnownProfileId(id, name);
  }

  /**
   * Создаёт исходный public-профиль кейса: копия "AAT-REAL pub 5" и её публикация в корень Cal ID.
   */
  async createSourceProfile(): Promise<void> {
    const template = (await this.readRootProfiles('public')).find(
      (profile) => profile.name === data.templateProfileName,
    );
    const templateId = this.getKnownProfileId(template?.id, data.templateProfileName);
    this.sourceId = await this.createInfoCopy('public', templateId, data.sourceName);
    await this.publishDraftProfile(this.source);
  }

  /**
   * Шарит исходный профиль технику B: INFO → 3dot → "Share with technician" → Email → "Next" →
   * Cal ID → "Next" → профиль отмечен → "Next" → "Add uses:" = 1 → "Share".
   */
  async submitRecipientShare(): Promise<void> {
    const { sharer } = this;
    sharer.recipientEmail = data.recipientEmail;
    await sharer.openProfileInfo(this.source);
    await sharer.openShareWizard();
    await sharer.fillTechnicianEmail(sharer.recipientEmail);
    await sharer.waitFor(sharer.nextButton.and(this.page.locator(':not(.disabled)')));
    await sharer.submitNextStep('GET', shareData.api.availableCalIds);
    await sharer.click(sharer.getCalIdItem(data.calId));
    await sharer.submitNextStep('POST', shareData.api.availableProfiles);
    // Визард открыт с INFO исходного профиля: профиль отмечен по умолчанию.
    const row = sharer.getTreeProfile(data.sourceName);
    await sharer.scrollToRow(row);
    await sharer.checkClass(row, data.checkedClass);
    await sharer.submitNextStep('POST', shareData.api.uses);
    await sharer.fill(sharer.getAddUsesInput(data.rateTag), data.addUses);
    await sharer.submitShareCreation();
    await sharer.waitFor(sharer.wizard, 'detached');
  }

  /**
   * Preconditions техника A: вход, исходный public-профиль, его копия и шара технику B.
   */
  async prepareSource(): Promise<void> {
    await this.logIn();
    this.signedIn = true;
    await this.createSourceProfile();
    this.ownerCopyId = await this.createInfoCopy('public', this.source, data.ownerCopyName);
    await this.submitRecipientShare();
  }

  /**
   * Прокручивает подгружаемую порциями таблицу папки, пока строка профиля не появится: папки других
   * прогонов идут первыми и вытесняют профили со первой страницы.
   * @param id Идентификатор профиля.
   */
  async scrollToProfileRow(id: number): Promise<void> {
    const rows = this.page.locator('app-table-body-row');
    const row = this.getProfileRowById(id);
    await test.step(`Прокрутить таблицу до строки профиля [id=${id}]`, () =>
      expect(async () => {
        if ((await row.count()) === 0) await rows.last().scrollIntoViewIfNeeded();
        await row.waitFor({ state: 'attached', timeout: data.rowScrollAttemptMs });
      }).toPass({ timeout: data.apiTimeoutMs }));
    await this.waitFor(row);
  }

  /**
   * Открывает стартовую страницу кейса — таблицу корня Cal ID на PUBLIC со строкой источника.
   */
  async openStartPage(): Promise<void> {
    await this.openFolder('public');
    await this.scrollToProfileRow(this.source);
  }

  /**
   * Нажимает "Delete" окна "DELETE 1 ITEM" и дожидается ответа стенда на удаление.
   */
  async submitDeleteDialog(): Promise<void> {
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.apiTimeoutMs,
    );
    await this.click(this.deleteConfirmButton);
    await this.checkEqual((await deleted()).ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Выполняет Cleanup: удаляет копию техника A через 3dot → "Delete" и источник, если тест упал до
   * его удаления, — только сущности этого прогона.
   */
  async deleteOwnProfiles(): Promise<void> {
    if (!this.signedIn) return;
    // По именам прогона: id копии неизвестен, если стенд не ответил на копирование вовремя.
    const names = [data.sourceName, data.ownerCopyName];
    for (const kind of ['public', 'draft'] as const) {
      const own = (await this.readRootProfiles(kind)).filter(
        (profile) => names.includes(profile.name) && isRunName(profile.name),
      );
      for (const profile of own) {
        await this.openFolder(kind);
        await this.scrollToProfileRow(profile.id);
        await this.deleteProfileRow(this.getProfileRowById(profile.id));
      }
    }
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
    const sharedId = recipient.sharedSourceId;
    const recipientCopyId = recipient.copyId;
    if (sharedId === undefined || recipientCopyId === undefined)
      throw new Error('Preconditions техника B не выполнены');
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
    await page.checkUndefined(
      (await page.readRootProfiles('public')).find((profile) => profile.id === sourceId),
      'исходный профиль в списке корня Cal ID владельца',
      expected.deleted,
    );

    // Шаг 4: записанная папка копии A (корень Cal ID на DRAFT); 4.1: копия там.
    // Корень DRAFT грузится порциями: открываем его с догрузкой до строки копии.
    await page.openDraftRoot(ownerCopyId);
    await page.checkVisibility(page.getProfileRowById(ownerCopyId), expected.ownerCopy);

    // Шаг 5: техник B — корень Cal ID на PUBLIC; 5.1: расшаренного профиля нет.
    await recipient.waitForProfileGone('public', sharedId);
    await recipient.openFolder('public');
    await recipient.waitFor(recipient.listRows.first());
    const recipientPublic = await recipient.readFolderProfiles('public');
    await recipient.checkUndefined(
      recipientPublic.find((profile) => profile.id === sharedId),
      'расшаренный профиль в корне Cal ID получателя',
      expected.recipientShare,
    );
    await recipient.checkElementCount(recipient.getRowById(sharedId), 0, expected.recipientShare);

    // Шаг 5: записанная папка копии B (корень Cal ID на DRAFT); 5.2: копии тоже нет.
    await recipient.waitForProfileGone('draft', recipientCopyId);
    await recipient.openFolder('draft');
    const recipientDraft = await recipient.readFolderProfiles('draft');
    await recipient.checkElementCount(
      recipient.getRowById(recipientCopyId),
      0,
      expected.recipientCopy,
    );
    await recipient.checkUndefined(
      recipientDraft.find((profile) => profile.id === recipientCopyId),
      'копия получателя в списке её папки',
      expectedResult,
    );
  }
}
