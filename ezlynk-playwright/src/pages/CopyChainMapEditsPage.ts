import { test, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_COPY_CHAIN_MAP_EDITS as data } from '../testdata/ecuProfileCopyChainMapEdits.js';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { ECU_PROFILE_SHARE_DELETE as deleteData } from '../testdata/ecuProfileShareDelete.js';
import { isRunName } from '../testdata/runData.js';
import {
  EcuEditorMapsPanel,
  formatExactText,
  formatIncrementedText,
} from './EcuEditorMapsPanel.js';
import { EcuProfileShareDeletePage } from './EcuProfileShareDeletePage.js';

type CopyChainFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCopyChainMapEditsFixtures.js').test>[2]
>[0];

/** Профиль из ответа списка корневой папки Cal ID. */
export type ListedProfile = { id: number; name: string };

/**
 * Техник A кейса AA-900763-001: собственный профиль 1 (копия "AAT-REAL pub 5"), правки мап 1 и 2
 * в ECU Editor, публикация, шара технику B через 3dot → "Share with technician", проверка 4.1;
 * Cleanup — "Delete shares" в записи техника B и удаление профиля 1 прогона.
 * Визард шаринга, публикация и "Delete shares" — как в AA-900875-001 (EcuProfileShareDeletePage).
 */
export class CopyChainMapEditsPage extends EcuProfileShareDeletePage {
  /** Идентификатор профиля 1 прогона. */
  private caseProfileId: number | undefined;

  /** Профиль 1 опубликован: Cleanup удаляет его с вкладки PUBLIC. */
  private published = false;

  /** Открытая вкладка ECU Editor техника A. */
  private panel: EcuEditorMapsPanel | undefined;

  /** Исходный текст ячейки строки 600 RPM мапы 2 (записан перед шагом 1). */
  private fuelInitialText: string | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page, repeatIndex);
  }

  /**
   * Возвращает идентификатор профиля 1 прогона.
   * @returns Идентификатор профиля.
   */
  get caseProfile(): number {
    if (this.caseProfileId === undefined) throw new Error('Профиль 1 прогона не создан');
    return this.caseProfileId;
  }

  /**
   * Возвращает открытую вкладку ECU Editor техника A.
   * @returns Панель редактора.
   */
  get editorPanel(): EcuEditorMapsPanel {
    if (!this.panel) throw new Error('ECU Editor техника A не открыт');
    return this.panel;
  }

  /**
   * Текст ячейки строки 600 RPM мапы 2 после правки шага 1 (исходное значение плюс 1).
   * @returns Ожидаемый текст ячейки.
   */
  get fuelEditedText(): string {
    if (this.fuelInitialText === undefined) throw new Error('Исходное значение мапы 2 не записано');
    return formatIncrementedText(this.fuelInitialText, data.increment);
  }

  /**
   * Читает профили корневой папки Cal ID через API стенда в сессии техника A.
   * @param kind Вкладка PUBLIC или DRAFT.
   * @returns Профили папки.
   */
  async readRootProfiles(kind: 'public' | 'draft'): Promise<ListedProfile[]> {
    const url = data.api.buildList(kind);
    const body = await test.step(`Прочитать список профилей техника A [вкладка=${kind}]`, () =>
      this.page.evaluate(async (path) => {
        const response = await fetch(path);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as { profiles?: { id: number; name: string }[] };
      }, url));
    return body.profiles ?? [];
  }

  /**
   * Preconditions: создаёт профиль 1 прогона копией "AAT-REAL pub 5" (3dot → "Copy" → имя → "Create"
   * без открытия редактора); копия попадает в DRAFT.
   */
  async copyTemplateProfile(): Promise<void> {
    // Корень PUBLIC техника A длинный (профили других прогонов), строка шаблона может быть не на
    // первой странице таблицы: шаблон ищется по имени в API списка и копируется с вкладки INFO.
    await this.openRoute(data.routes.buildRoot('public'));
    const templates = (await this.readRootProfiles('public')).filter(
      (profile) => profile.name === data.templateName,
    );
    await this.checkEqual(templates.length, 1, `профилей "${data.templateName}" в корне PUBLIC`);
    await this.openProfileInfo(templates[0]?.id ?? 0);
    await this.click(this.profileMenuButton);
    // Окно Copy само подставляет имя ответом CopyName; имя вводится только после него.
    const named = this.trackSlowResponse('PUT', (path) => path === data.api.copyName);
    await this.click(this.getMenuItem(data.menu.copy));
    await test.step(`Дождаться имени копии [путь=${data.api.copyName}]`, () => named);
    await this.fill(this.copyNameInput, data.profileName);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.trackSlowResponse(
      'POST',
      (path) => path === data.api.copyProfile,
      data.copyTimeoutMs,
    );
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await test.step(`Дождаться копии профиля [путь=${data.api.copyProfile}]`, () =>
      created);
    await this.checkEqual(response.ok(), true, 'копирование шаблона профиля 1 принято стендом');
    this.caseProfileId = ((await response.json()) as { id: number }).id;
    await this.waitFor(this.infoModalContent.first());
    await this.click(this.getModalButton('app-info-modal', 'OK').first());
    await this.waitFor(this.infoModalContent.first(), 'detached');
  }

  /**
   * Preconditions техника A: вход, профиль 1 прогона, стартовая страница "ECU Profiles".
   * @param recipientEmail Email подготовленного техника B (шар ему ещё нет — техник новый).
   */
  async prepareCopyChainCase(recipientEmail: string): Promise<void> {
    this.recipientEmail = recipientEmail;
    await this.logIn();
    this.loggedIn = true;
    await this.copyTemplateProfile();
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
  }

  /**
   * Нажимает пункт "Open in Editor" открытого меню 3dot и подключает открывшуюся вкладку редактора.
   * @param name Имя профиля для проверки заголовка вкладки.
   * @returns Панель редактора.
   */
  async openEditorFromMenu(name: string): Promise<EcuEditorMapsPanel> {
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getMenuItem(data.menu.openInEditor));
    const editor = await test.step(`Дождаться вкладки ECU Editor [профиль=${name}]`, () => opened);
    const panel = new EcuEditorMapsPanel(editor, this.caseProfile);
    this.panel = panel;
    await panel.waitForEditorReady();
    await panel.checkProfileOpened(name);
    return panel;
  }

  /**
   * Шаг 1: открывает draft-профиль 1 в ECU Editor (3dot вкладки INFO → "Open in Editor").
   * @returns Панель редактора.
   */
  async openDraftInEditor(): Promise<EcuEditorMapsPanel> {
    await this.openRoute(deleteData.routes.buildInfo('draft', this.caseProfile));
    await this.click(this.profileMenuButton);
    return this.openEditorFromMenu(data.profileName);
  }

  /**
   * Открывает опубликованный профиль 1 в ECU Editor: 3dot вкладки INFO → "Open in Editor".
   * @returns Панель редактора.
   */
  async openPublishedInEditor(): Promise<EcuEditorMapsPanel> {
    await this.openProfileInfo(this.caseProfile);
    await this.click(this.profileMenuButton);
    return this.openEditorFromMenu(data.profileName);
  }

  /**
   * Шаг 1: правки мапы 1 (81 → 85) и мапы 2 (строка 600 RPM, первый столбец +1) с записью исходных
   * значений, затем "Exit".
   */
  async applyProfileEdits(): Promise<void> {
    const panel = this.editorPanel;
    const { speedLimits, fuelQuantity } = data;
    await panel.selectMap(speedLimits.map);
    const input = panel.getParameterInput(speedLimits.parameter);
    await panel.checkValue(input, speedLimits.initialValue);
    const response = await panel.submitParameterValue(speedLimits.parameter, speedLimits.newValue);
    await panel.checkEqual(
      response.ok(),
      true,
      `сохранение "${speedLimits.parameter}" принято стендом`,
    );
    await panel.checkValue(input, speedLimits.newValue);
    await panel.selectMap(fuelQuantity.map);
    await panel.checkText(
      panel.getRowHeader(fuelQuantity.cell.y),
      formatExactText(fuelQuantity.cell.label),
    );
    this.fuelInitialText = await panel.applyCellIncrement(fuelQuantity.map, fuelQuantity.cell);
    await panel.closeWithExit();
    this.panel = undefined;
  }

  /**
   * Подготовка к шагу 2: публикует профиль 1 (3dot → "Publish" → "Next" → "Publish"): шарится только
   * опубликованный профиль.
   */
  async publishCaseProfile(): Promise<void> {
    this.published = true;
    await this.publishDraftProfile(this.caseProfile);
  }

  /**
   * Шаг 2: 3dot профиля 1 → "Share with technician": Email техника B, "Next", Cal ID, "Next",
   * отмечен только профиль 1, "Next", "Share".
   */
  async submitRecipientShare(): Promise<void> {
    await this.openProfileInfo(this.caseProfile);
    await this.openShareWizard();
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);
    const calId = this.getCalIdItem(data.calId);
    await this.click(calId);
    await this.waitFor(calId.locator('.wizard-row__checkmark img'));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    await this.checkClass(this.getTreeProfile(data.profileName), /(^|\s)_checked(\s|$)/);
    await this.checkElementCount(this.checkedTreeProfiles, 1);
    await this.submitNextStep('POST', shareData.api.uses);
    await this.submitShareCreation();
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Проверка 4.1: в корне Cal ID техника A есть только профиль 1 (копии техника B нет ни на PUBLIC,
   * ни на DRAFT), а в его ECU Editor сохранились правки мап 1 и 2.
   * @param expected Текст пункта 4.1.
   */
  async checkOnlyProfileOne(expected: string): Promise<void> {
    const caseNames = [data.profileName, data.copyName];
    const listed = [
      ...(await this.readRootProfiles('public')),
      ...(await this.readRootProfiles('draft')),
    ];
    await this.checkDeepEqual(
      listed.map((profile) => profile.name).filter((name) => caseNames.includes(name)),
      [data.profileName],
      'профили кейса в корне Cal ID техника A (PUBLIC и DRAFT)',
      expected,
    );
    const panel = await this.openPublishedInEditor();
    await panel.checkProfileOneEdits(this.fuelEditedText, expected);
    await panel.closeWithExit();
    this.panel = undefined;
  }

  /**
   * Удаляет профиль: 3dot вкладки INFO → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * @param kind Вкладка, на которой лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteProfileFromInfo(kind: 'public' | 'draft', id: number): Promise<void> {
    await this.openRoute(deleteData.routes.buildInfo(kind, id));
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.delete));
    const modal = this.page.locator('app-delete-ecu-item-modal .modal-adaptive-content-holder');
    await this.checkText(modal.locator('app-modal-title'), data.deleteItemModalTitle);
    const deleted = this.trackSlowResponse('DELETE', (path) => path === data.api.deleteItems);
    await this.click(modal.locator('app-button').filter({ hasText: /^\s*Delete\s*$/ }));
    const response = await test.step(`Дождаться удаления профиля [id=${id}]`, () => deleted);
    await this.checkEqual(response.ok(), true, 'удаление профиля 1 принято стендом');
  }

  /**
   * Cleanup: удаляет профиль 1 этого прогона (по id или по имени с меткой прогона) с PUBLIC и DRAFT.
   */
  async deleteCaseProfile(): Promise<void> {
    if (!this.loggedIn) return;
    for (const kind of ['public', 'draft'] as const) {
      const ids = (await this.readRootProfiles(kind))
        .filter(
          (profile) =>
            profile.id === this.caseProfileId ||
            (profile.name === data.profileName && isRunName(profile.name)),
        )
        .map((profile) => profile.id);
      for (const id of new Set(ids)) await this.deleteProfileFromInfo(kind, id);
    }
  }

  /**
   * Cleanup техника A: закрывает ECU Editor, "Delete shares" в записи техника B на вкладке
   * "SHARED BY ME" и "Delete" в окне "DELETE SHARES", затем удаляет профиль 1 прогона — так мапы 1 и 2
   * общих профилей остаются в исходном состоянии.
   */
  async cleanUpCase(): Promise<void> {
    await cleanUpAll([
      async () => this.panel?.closeIfOpen(),
      () => this.cleanUpShares(),
      () => this.deleteCaseProfile(),
    ]);
  }

  /**
   * Сценарий AA-900763-001: правки мап 1 и 2 техника A и мап 3 и 4 техника B в копии профиля 1.
   * @param fixtures Техник A, техник B и текст последнего ожидаемого результата.
   */
  static async checkCopyChainMapEdits({
    copyChainMapEditsPage: page,
    copyChainMapEditsRecipient: recipient,
    expectedResult,
  }: CopyChainFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: техник A открывает профиль 1 в ECU Editor, правит мапы 1 и 2 и нажимает "Exit".
    await page.openDraftInEditor();
    await page.applyProfileEdits();

    // Подготовка к шагу 2: шарится опубликованный профиль — профиль 1 публикуется.
    await page.publishCaseProfile();

    // Шаг 2: 3dot → "Share with technician" технику B, Cal ID, только профиль 1, "Share".
    await page.submitRecipientShare();

    // Шаг 3: техник B создаёт копию профиля 1 "profile1_copy" (3dot → "Copy" → "Create").
    await recipient.openSharedProfileList();
    await recipient.copySharedProfile();

    // Шаг 4: техник B открывает profile1_copy в ECU Editor, правит мапы 3 и 4 и нажимает "Exit".
    await recipient.openCopyInEditor();
    await recipient.applyAxisEdits();

    // 4.1 — у техника A только профиль 1 с правками мап 1 и 2.
    await page.checkOnlyProfileOne(expected.techA);

    // 4.2 — у техника B профиль 1 (мапы 1 и 2) и profile1_copy (мапы 1–4).
    await recipient.checkCaseProfilesListed(expected.techB);
    await recipient.checkProfileOneEdits(page.fuelEditedText, expected.techB);
    await recipient.checkCopyEdits(page.fuelEditedText, expected.techB);
    // expectedResult — текст пункта 4.2 из uiExpectedResults.json: мапа 4 в profile1_copy.
    await recipient.checkText(recipient.lastAxisCell, recipient.lastAxisText, expectedResult);
  }
}
