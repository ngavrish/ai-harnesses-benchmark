import { test, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { ECU_PROFILE_SHARED_MAP_EDITS as data } from '../testdata/ecuProfileSharedMapEdits.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileShareDeletePage } from './EcuProfileShareDeletePage.js';
import { formatExactText, SharedMapEditsViewer } from './SharedMapEditsViewer.js';

type SharedMapEditsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSharedMapEditsFixtures.js').test>[2]
>[0];

/** Профиль из ответа списка папки Cal ID. */
type ListedProfile = { id: number; name: string };

/**
 * Техник A кейса AA-900762-001: правки мап профиля 1 в ECU Editor, публикация профиля 1, его шара
 * технику B через 3dot → "Share with technician" и просмотр профиля в ECU Editor; Cleanup —
 * "Delete shares" в записи техника B и удаление профиля 1 этого прогона. Визард шаринга, публикация
 * и "Delete shares" — как в AA-900875-001 (EcuProfileShareDeletePage на той же странице).
 */
export class EcuProfileSharedMapEditsPage extends SharedMapEditsViewer {
  /** Визард шаринга, публикация и "Delete shares" на странице техника A. */
  private readonly sharer: EcuProfileShareDeletePage;

  /** Публикация профиля 1 запущена: Cleanup ищет его на вкладке PUBLIC. */
  private publishStarted = false;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
    super(page);
    this.sharer = new EcuProfileShareDeletePage(page, 0);
  }

  /**
   * Подключает ожидание ответа стенда с тайм-аутом долгих операций.
   * @param method HTTP-метод запроса.
   * @param pathname Путь запроса.
   * @returns Ожидание ответа.
   */
  startSlowApiWait(method: string, pathname: string): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === pathname,
      { timeout: data.apiTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Подготовка к шагу 2: публикует профиль 1 (3dot вкладки INFO → "Publish" → "Next" → "Publish"):
   * шарится только опубликованный профиль, а опубликованный в ECU Editor не редактируется.
   */
  async publishCaseProfile(): Promise<void> {
    this.publishStarted = true;
    await this.sharer.publishDraftProfile(this.caseCopyId);
  }

  /**
   * Шаг 2: расшаривает профиль 1 технику B через 3dot вкладки INFO → "Share with technician":
   * Email, "Next", Cal ID, "Next", отмечен только профиль 1 с тиром "Full access", "Next", "Share".
   * @param recipientEmail Email техника B.
   */
  async submitRecipientShare(recipientEmail: string): Promise<void> {
    const sharer = this.sharer;
    sharer.recipientEmail = recipientEmail;
    await sharer.openProfileInfo(this.caseCopyId);
    await sharer.openShareWizard();
    await sharer.fillTechnicianEmail(recipientEmail);
    await this.waitFor(sharer.nextButton.and(this.page.locator(':not(.disabled)')));
    await sharer.submitNextStep('GET', shareData.api.availableCalIds);
    const calId = sharer.getCalIdItem(data.calId);
    await this.click(calId);
    await this.waitFor(calId.locator('.wizard-row__checkmark img'));
    await sharer.submitNextStep('POST', shareData.api.availableProfiles);
    const profile = sharer.getTreeProfile(data.profileName);
    await this.checkClass(profile, /(^|\s)_checked(\s|$)/);
    await this.checkElementCount(sharer.checkedTreeProfiles, 1);
    const tier = sharer.getTierControl(data.profileName);
    await this.click(tier);
    await this.click(
      sharer.getTierOptions(data.profileName).filter({
        hasText: formatExactText(data.fullAccessTier),
      }),
    );
    await this.checkText(
      tier.locator('app-dropdown-match .content'),
      formatExactText(data.fullAccessTier),
    );
    await sharer.submitNextStep('POST', shareData.api.uses);
    await sharer.submitShareCreation();
    await this.waitFor(sharer.wizard, 'detached');
  }

  /**
   * Открывает опубликованный профиль 1 техника A в ECU Editor: 3dot вкладки INFO → "Open in Editor".
   */
  async openPublishedInEditor(): Promise<void> {
    await this.sharer.openProfileInfo(this.caseCopyId);
    await this.click(this.sharer.profileMenuButton);
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getMenuItem(data.menu.openInEditor));
    const editor = await test.step(`Дождаться вкладки ECU Editor [id=${this.caseCopyId}]`, () =>
      opened);
    await this.attachOpenedEditor(editor);
  }

  /**
   * Читает профили вкладки PUBLIC папки Cal ID через API стенда в сессии техника A.
   * @returns Профили PUBLIC.
   */
  async readPublicProfiles(): Promise<ListedProfile[]> {
    const url = `${shareData.api.list}?sortBy=name&sortDir=asc&owner=3&source=3&take=200&skip=0`;
    const body = await test.step(`Прочитать список профилей [путь=${shareData.api.list}]`, () =>
      this.page.evaluate(async (path) => {
        const response = await fetch(path);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as { profiles?: ListedProfile[] };
      }, url));
    return body.profiles ?? [];
  }

  /**
   * Удаляет опубликованный профиль: 3dot вкладки INFO → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * @param id Идентификатор профиля.
   */
  async deletePublishedProfile(id: number): Promise<void> {
    await this.sharer.openProfileInfo(id);
    await this.click(this.sharer.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.delete));
    const deleted = this.startSlowApiWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.menu.delete));
    const response = await test.step(`Дождаться HTTP-ответа [путь=${data.api.deleteItems}]`, () =>
      deleted);
    await this.checkEqual(response.ok(), true, 'удаление профиля 1 принято стендом');
  }

  /**
   * Удаляет опубликованный профиль 1 этого прогона (по id или по имени с меткой прогона).
   */
  async deletePublishedCaseProfile(): Promise<void> {
    let createdId: number | undefined;
    try {
      createdId = this.caseCopyId;
    } catch {
      createdId = undefined;
    }
    const ids = (await this.readPublicProfiles())
      .filter(
        (profile) =>
          profile.id === createdId ||
          (profile.name === data.profileName && isRunName(profile.name)),
      )
      .map((profile) => profile.id);
    for (const id of new Set(ids)) await this.deletePublishedProfile(id);
  }

  /**
   * Cleanup: закрывает ECU Editor, "Delete shares" в записи техника B на вкладке "SHARED BY ME" и
   * "Delete" в окне "DELETE SHARES", затем удаляет профиль 1 этого прогона (PUBLIC и DRAFT).
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeEditorWithExit(),
      () => this.sharer.deleteRecipientShares(),
      async () => {
        if (this.publishStarted) await this.deletePublishedCaseProfile();
      },
      () => super.cleanUpCase(),
    ]);
  }

  /**
   * Сценарий AA-900762-001: правки мап 1 и 2 техника A в профиле 1 видны технику B после шаринга
   * профиля с "Full access" и самому технику A.
   * @param fixtures Страница техника A, техник B и текст последнего ожидаемого результата.
   */
  static async checkSharedMapEditsVisible({
    sharedMapEditsPage: page,
    sharedMapEditsRecipient: recipient,
    expectedResult,
  }: SharedMapEditsFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: профиль 1 в ECU Editor, правки мап 1 и 2 (исходные значения строки 600 RPM
    // записываются перед правкой), "Exit".
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.profileName));
    await page.applySpeedLimitEdits();
    await page.applyFuelQuantityEdits();
    await page.closeEditorWithExit();

    // Подготовка к шагу 2: шарится опубликованный профиль — профиль 1 публикуется.
    await page.publishCaseProfile();

    // Шаг 2: 3dot → "Share with technician" технику B, Cal ID, профиль 1, "Full access", "Share".
    await page.submitRecipientShare(recipient.email);

    // Шаг 3: техник B открывает профиль 1 в ECU Editor и просматривает мапы 1 и 2.
    await recipient.openSharedProfileList();
    const viewer = await recipient.openSharedProfileEditor();
    await viewer.checkText(viewer.editorProfileName, formatExactText(data.profileName));
    await viewer.checkMapEditsShown(expected.techBSees);
    await viewer.checkText(
      viewer.lastFuelRowCell,
      formatExactText(data.fuelQuantity.newValue),
      expected.techBSees,
    );

    // 3.1 — техник A видит те же сохранённые изменения в своём профиле 1.
    await page.openPublishedInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.profileName));
    await page.checkMapEditsShown(expected.techASees);
    // expectedResult — текст пункта 3.1 (техник A) из uiExpectedResults.json: столбец 74.
    await page.checkText(
      page.lastFuelRowCell,
      formatExactText(data.fuelQuantity.newValue),
      expectedResult,
    );
  }
}
