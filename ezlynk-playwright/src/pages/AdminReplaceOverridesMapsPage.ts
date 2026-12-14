import { test, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  type MapActor,
  ADMIN_REPLACE_OVERRIDES_MAPS as data,
  readEnv,
} from '../testdata/adminReplaceOverridesMaps.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../uiFixtures.js';
import type { AdminReplaceOverridesAdmin } from './AdminReplaceOverridesAdmin.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w2.js';
import { formatExactText, ReplaceOverridesTechnician } from './ReplaceOverridesTechnician.js';

type AdminReplaceOverridesMapsFixtures = Parameters<
  Parameters<typeof import('../testdata/adminReplaceOverridesMapsFixtures.js').test>[2]
>[0];

type MapConfigsWindow = { aa901193MapConfigs?: Promise<boolean> };

/**
 * Техник A кейса AA-901193-001: profile_1 из R672350BCA.bin (Cal ID R672350BTR, ECM — config_1), его
 * обычная копия и шара технику B; сценарий шагов 1–8 кейса вместе с администратором и техником B.
 */
export class AdminReplaceOverridesMapsPage extends ReplaceOverridesTechnician {
  /** Вкладка "BINARIES & CONFIGURATIONS" и окно скачивания BIN-файла (та же сессия техника A). */
  private readonly binary: EcuProfileBinaryDownloadPage;

  /** Содержимое R672350BCA.bin, скачанного с общего профиля. */
  private binFile?: Buffer;

  /** Id profile_1 (PUBLIC). */
  profileId: number | undefined;

  /** Id обычной копии profile_1 (DRAFT). */
  copyId: number | undefined;

  /** Id шары profile_1 у техника B. */
  shareId: number | undefined;

  /** Наборы мап до замены по актёрам. */
  readonly mapsBefore = new Map<MapActor, string[]>();

  /**
   * Связывает страницу техника A с администратором и техником B кейса.
   * @param page Браузерная страница теста (сессия техника A).
   * @param admin Администратор кейса в отдельном контексте.
   * @param recipient Техник B в отдельном контексте.
   */
  constructor(
    page: Page,
    readonly admin: AdminReplaceOverridesAdmin,
    readonly recipient: ReplaceOverridesTechnician,
  ) {
    super(page, data.accounts.techA);
    this.binary = new EcuProfileBinaryDownloadPage(page);
  }

  /**
   * Находит видимый шаг открытого визарда.
   * @returns Локатор шага.
   */
  get wizardStep(): Locator {
    return this.page.locator(data.selectors.wizardStep);
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта.
   * @returns Локатор пункта.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку видимого шага визарда по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getWizardButton(text: string): Locator {
    return this.wizardStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку 3dot профиля на его вкладке INFO.
   * @returns Локатор кнопки.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Возвращает id подготовленного профиля актёра.
   * @param actor Актёр кейса.
   * @returns Идентификатор профиля.
   */
  getActorProfileId(actor: MapActor): number {
    const id = { profile: this.profileId, copy: this.copyId, share: this.shareId }[actor];
    if (id === undefined) throw new Error(`Профиль актёра "${actor}" не подготовлен`);
    return id;
  }

  /**
   * Возвращает ожидаемый набор мап актёра после замены: набор до замены с переименованной мапой.
   * @param actor Актёр кейса.
   * @returns Отсортированные имена мап.
   */
  getExpectedMaps(actor: MapActor): string[] {
    const before = this.mapsBefore.get(actor);
    if (!before) throw new Error(`Набор мап "${actor}" до замены не снят`);
    return before.map((name) => (name === data.renamedMap ? data.renamedMapNew : name)).sort();
  }

  /**
   * Скачивает R672350BCA.bin с вкладки "BINARIES & CONFIGURATIONS" общего профиля "AAT-REAL RAM 4MB"
   * с подтверждением паролем техника A (профиль не меняется).
   */
  async saveBinFile(): Promise<void> {
    await this.binary.restoreAccountPasswordMethod();
    const { profileId, calId, fileName } = data.binSource;
    await this.openRoute(data.routes.buildProfileTab('public', calId, profileId, 'files'));
    await this.click(this.binary.ecmDownloadLink);
    await this.fill(this.binary.modalPasswordInput, readEnv(data.accounts.techA.passwordVar), {
      sensitive: true,
    });
    const download = await this.binary.confirmDownload(
      data.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    this.binFile = await test.step(`Прочитать скачанный файл [файл=${fileName}]`, async () =>
      readFile(await download.path()));
  }

  /**
   * Нажимает кнопку видимого шага визарда и дожидается следующего шага; клик, отброшенный стендом
   * (до готовности шага или в задержке app-button), повторяется.
   * @param button Текст кнопки.
   * @param nextTitle Заголовок следующего шага.
   */
  async submitWizardStep(button: string, nextTitle: RegExp): Promise<void> {
    const title = this.wizardStep.locator('app-modal-title .title').filter({ hasText: nextTitle });
    for (let attempt = 1; attempt <= data.stepClickAttempts; attempt += 1) {
      await this.click(this.getWizardButton(button));
      const isShown =
        await test.step(`Дождаться шага визарда [шаг=${nextTitle}, попытка=${attempt}]`, () =>
          title.waitFor({ timeout: data.stepWaitMs }).then(
            () => true,
            () => false,
          ));
      if (isShown) return;
    }
    await this.checkVisibility(title);
  }

  /**
   * Preconditions: создаёт profile_1 визардом из корня Cal ID: "+ New" → "Create ECU Profile" → имя →
   * R672350BCA.bin, OEM "No" → ECM default (config_1), TCM "No configuration" → детали → "PUBLIC PROFILE"
   * без "Open in Editor" → "Create"; проверяет, что ECM-конфигурация профиля — config_1.
   */
  async createProfile(): Promise<void> {
    if (!this.binFile) throw new Error(`Файл ${data.binSource.fileName} не скачан`);
    const listed = this.startApiWait('GET', `/api/ECUProfile/list/public/${data.calId}`);
    await this.openRoute(data.routes.buildRoot('public', data.calId));
    await listed();
    const newButton = this.page.locator('app-ecu-profiles-add-button');
    await this.waitFor(newButton);
    const mapConfigsPath = data.api.buildMapConfigs(data.calId);
    await test.step(`Выполнить отслеживание загрузки конфигураций [путь=${mapConfigsPath}]`, () =>
      this.page.evaluate((resource) => {
        (window as MapConfigsWindow).aa901193MapConfigs = new Promise<boolean>((resolve) => {
          new PerformanceObserver((list, observer) => {
            if (list.getEntries().some((entry) => entry.name.includes(resource))) {
              observer.disconnect();
              resolve(true);
            }
          }).observe({ type: 'resource', buffered: true });
        });
      }, mapConfigsPath));
    await this.click(newButton);
    await this.click(this.getMenuItem(data.menu.createProfile));
    await test.step(`Дождаться загрузки конфигураций [CalId=${data.calId}]`, () =>
      this.page.evaluate(() => (window as MapConfigsWindow).aa901193MapConfigs));
    await this.submitWizardStep(data.buttons.next, data.profileSteps.name);
    const nameInput = this.wizardStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.profileName);
    await this.checkValue(nameInput, data.profileName);
    await this.submitWizardStep(data.buttons.next, data.profileSteps.upload);
    const input = this.wizardStep.locator('input[type="file"]').first();
    await this.waitFor(input, 'attached');
    const buffer = this.binFile;
    await test.step(`Выбрать BIN-файл [файл=${data.binSource.fileName}]`, () =>
      input.setInputFiles({
        name: data.binSource.fileName,
        mimeType: 'application/octet-stream',
        buffer,
      }));
    const oemNo = this.wizardStep.locator('.oem app-radio').filter({ hasText: data.texts.oemNo });
    await test.step(`Дождаться проверки файла стендом [файл=${data.binSource.fileName}]`, () =>
      oemNo.waitFor({ timeout: data.fileTransferTimeoutMs }));
    await this.click(oemNo.locator('label'));
    await this.checkClass(oemNo.locator('.dot'), /\bchecked\b/);
    await this.submitWizardStep(data.buttons.next, data.profileSteps.configuration);
    const noConfigRows = this.wizardStep.locator(
      `.list-item[test-id$="${data.selectors.noConfigSuffix}"]`,
    );
    await this.checkElementCount(noConfigRows, 2);
    const ecmTestId = await this.getAttribute(noConfigRows.nth(0), 'test-id', { required: true });
    const ecmDefault = this.wizardStep.locator(
      `.list-item[test-id="${ecmTestId.replace(data.selectors.noConfigSuffix, data.selectors.defaultConfigSuffix)}"]`,
    );
    await this.checkTextContains(ecmDefault, data.configurationName);
    await this.click(ecmDefault);
    await this.checkClass(ecmDefault, /\bcheck\b/);
    await this.click(noConfigRows.nth(1));
    await this.checkClass(noConfigRows.nth(1), /\bcheck\b/);
    await this.submitWizardStep(data.buttons.next, data.profileSteps.details);
    await this.submitWizardStep(data.buttons.next, data.profileSteps.createAs);
    const publicRadio = this.wizardStep.locator('app-radio[test-id$="_radio_force-publish_true"]');
    await this.click(publicRadio.locator('label'));
    await this.checkClass(publicRadio.locator('.dot'), /\bchecked\b/);
    const openInEditor = this.wizardStep.locator('app-check-box[test-id$="_open-in-editor"]');
    await this.waitFor(openInEditor.locator('.icon'));
    if ((await openInEditor.locator('.icon.checked').count()) > 0) await this.click(openInEditor);
    await this.checkElementCount(openInEditor.locator('.icon.checked'), 0);
    const created = this.startApiWait('POST', data.api.createProfile, data.fileTransferTimeoutMs);
    await this.click(
      this.wizardStep
        .locator('app-button')
        .filter({ hasText: formatExactText(data.buttons.create) }),
    );
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание profile_1 принято стендом');
    const { id } = (await response.json()) as { id?: number };
    if (typeof id !== 'number') throw new Error(`Ответ ${data.api.createProfile} без id профиля`);
    this.profileId = id;
    const profile = await this.readProfile(id);
    await this.checkEqual(
      profile.ecmConfigFile?.name,
      data.configurationName,
      'ECM-конфигурация profile_1',
    );
  }

  /**
   * Открывает вкладку INFO profile_1 и дожидается кнопки 3dot.
   */
  async openProfileInfo(): Promise<void> {
    const id = this.getActorProfileId('profile');
    await this.openRoute(data.routes.buildProfileTab('public', data.calId, id, 'info'));
    await this.waitFor(this.profileMenuButton);
  }

  /**
   * Preconditions: обычная копия profile_1 в DRAFT: 3dot → "Copy" → имя → без "Open in editor" → "Create".
   * Долгий ответ стенд может показать окном "REQUEST NOT COMPLETED", но копия создаётся — она ищется по имени.
   */
  async createCopy(): Promise<void> {
    await this.openProfileInfo();
    await this.click(this.profileMenuButton);
    const named = this.startApiWait('PUT', data.api.copyName);
    await this.click(this.getMenuItem(data.menu.copy));
    await named();
    const modal = this.page.locator(data.selectors.copyModal);
    await this.fill(modal.locator('input[formcontrolname="name"]'), data.copyName);
    const openInEditor = modal.locator('app-check-box.open-in-editor');
    if ((await openInEditor.locator('.icon.checked').count()) > 0)
      await this.click(openInEditor.locator('.icon'));
    await this.checkElementCount(openInEditor.locator('.icon.checked'), 0);
    const copied = this.startApiWait('POST', data.api.copyProfile, data.slowApiTimeoutMs);
    await this.click(modal.locator('app-button').filter({ hasText: formatExactText('Create') }));
    await copied().catch(() => undefined);
    const okButton = this.page
      .locator(`${data.selectors.infoModal} app-button`)
      .filter({ hasText: formatExactText(data.buttons.ok) });
    await test.step(`Дождаться окна результата копирования [копия=${data.copyName}]`, () =>
      okButton
        .first()
        .waitFor({ timeout: data.loadTimeoutMs })
        .catch(() => undefined));
    if (await okButton.first().isVisible()) await this.click(okButton.first());
    await test.step(`Дождаться копии на вкладке DRAFT [копия=${data.copyName}]`, () =>
      expect(async () => {
        this.copyId = await this.findProfileId('draft', data.copyName);
        expect(this.copyId, `копия "${data.copyName}" на вкладке DRAFT`).toBeDefined();
      }).toPass({ timeout: data.slowApiTimeoutMs }));
  }

  /**
   * Preconditions: шара profile_1 технику B: 3dot → "Share with technician" → email техника B → Next
   * (Cal ID) → Next (profile_1 отмечен, "Full access") → Next → "Share".
   */
  async submitShare(): Promise<void> {
    await this.openProfileInfo();
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.share));
    await this.fill(
      this.wizardStep.locator(data.selectors.shareEmailInput),
      readEnv(data.accounts.techB.emailVar),
      { sensitive: true },
    );
    const next = this.getWizardButton(data.buttons.next);
    await this.waitFor(next.and(this.page.locator(':not(.disabled)')));
    const calIdRow = this.wizardStep.locator('.state-choose-calId-item').filter({
      has: this.page.locator('.state-choose-calId-item__name', {
        hasText: formatExactText(data.calId),
      }),
    });
    await this.click(next);
    await this.waitFor(calIdRow);
    const calIdCheckmark = calIdRow.locator('.wizard-row__checkmark img');
    if (!(await calIdCheckmark.isVisible())) await this.click(calIdRow);
    await this.waitFor(calIdCheckmark);
    const profileRow = this.wizardStep
      .locator('li.ecu-profiles-and-folders-tree__row._ecu-profile')
      .filter({ hasText: data.profileName });
    await this.click(next);
    await this.waitFor(profileRow);
    await this.checkClass(profileRow, /(^|\s)_checked(\s|$)/);
    await this.click(next);
    const shareButton = this.getWizardButton(data.buttons.share);
    await this.waitFor(shareButton);
    const shared = this.startApiWait('POST', data.api.share, data.slowApiTimeoutMs);
    await this.click(shareButton);
    const response = await shared();
    await this.checkEqual(response.ok(), true, 'шара profile_1 принята стендом');
    await this.waitFor(this.wizardStep, 'detached');
  }

  /**
   * Preconditions техника B: находит шару profile_1 в корне Cal ID на вкладке PUBLIC.
   */
  async findShare(): Promise<void> {
    await test.step(`Дождаться шары у техника B [профиль=${data.profileName}]`, () =>
      expect(async () => {
        this.shareId = await this.recipient.findProfileId('public', data.profileName);
        expect(this.shareId, `шара "${data.profileName}" у техника B`).toBeDefined();
      }).toPass({ timeout: data.loadTimeoutMs }));
  }

  /**
   * Preconditions: снимает наборы мап profile_1, копии (техник A) и шары (техник B) до замены; во всех
   * должна быть мапа, которую переименовывает файл замены.
   */
  async recordMapsBefore(): Promise<void> {
    const actors: Array<[MapActor, ReplaceOverridesTechnician]> = [
      ['profile', this],
      ['copy', this],
      ['share', this.recipient],
    ];
    for (const [actor, technician] of actors) {
      const names = await technician.readMapsBeforeReplacement(this.getActorProfileId(actor));
      await this.checkContains(names, data.renamedMap, `мапа до замены у актёра "${actor}"`);
      this.mapsBefore.set(actor, names);
    }
  }

  /**
   * Удаляет профиль через вкладку INFO: 3dot → "Delete" → "Delete" в окне "DELETE 1 ITEM".
   * @param folder Вкладка, где лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteProfileFromInfo(folder: 'public' | 'draft', id: number): Promise<void> {
    await this.openRoute(data.routes.buildProfileTab(folder, data.calId, id, 'info'));
    await this.click(this.profileMenuButton);
    await this.click(
      this.page
        .locator('app-ecu-profile-context-menu app-context-menu-item')
        .filter({ hasText: formatExactText(data.menu.delete) }),
    );
    const deleted = this.startApiWait('DELETE', data.api.deleteItems, data.slowApiTimeoutMs);
    await this.click(
      this.page
        .locator(`${data.selectors.deleteModal} app-button`)
        .filter({ hasText: formatExactText(data.buttons.delete) }),
    );
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Удаляет копию и profile_1 этого прогона (удаление profile_1 снимает шару технику B).
   */
  async deleteRunProfiles(): Promise<void> {
    if (!this.signedIn) return;
    const names = new Set([data.profileName, data.copyName]);
    for (const folder of ['draft', 'public'] as const) {
      const { profiles = [] } = await this.readList(folder, data.calId);
      const own = profiles.filter((item) => names.has(item.name) && isRunName(item.name));
      for (const item of own) await this.deleteProfileFromInfo(folder, item.id);
    }
    this.profileId = undefined;
    this.copyId = undefined;
    this.shareId = undefined;
  }

  /**
   * Cleanup техника A: закрывает ECU Editor, удаляет свои профили и скачанный BIN-файл.
   */
  async cleanUp(): Promise<void> {
    await this.closeEditor();
    await this.deleteRunProfiles();
    await this.binary.deleteDownloadedFiles();
  }

  /**
   * Шаги 7–8 для одного актёра: открывает профиль в ECU Editor, дожидается репарса, проверяет 7.1, закрывает
   * окно и сравнивает мапы с ожидаемым набором (8.1).
   * @param actor Актёр кейса.
   * @param technician Техник, под которым открывается профиль.
   * @param expectedMaps Текст пункта 8.1 для проверки мап.
   */
  async checkActorReparsed(
    actor: MapActor,
    technician: ReplaceOverridesTechnician,
    expectedMaps: string,
  ): Promise<void> {
    const id = this.getActorProfileId(actor);
    await technician.openEditor(id);
    await technician.waitForReparse(id);
    if (actor === 'share') {
      // У шары техника B конфигурация скрыта: оверрайд виден по запущенному при открытии репарсу.
      await this.checkVisibility(technician.reparseResult, data.expected.overrides);
    }
    // 7.1: профиль разобран заново без сообщения об ошибке.
    await this.checkElementCount(technician.reparseFailure, 0, data.expected.reparsed);
    await this.checkText(
      technician.reparseHeader,
      data.texts.reparseSuccess,
      data.expected.reparsed,
    );
    await technician.closeReparseModal();
    // 8.1: мапы актёра совпадают с ожидаемым набором.
    await this.checkDeepEqual(
      await technician.readMapNames(),
      this.getExpectedMaps(actor),
      `мапы актёра "${actor}" после репарса`,
      expectedMaps,
    );
    await technician.closeEditor();
  }

  /**
   * Сценарий AA-901193-001: администратор заменяет config_1 файлом с изменёнными мапами; profile_1 и
   * копия закрепляются за новой конфигурацией, все затронутые профили разбираются заново без ошибки и
   * показывают ожидаемые мапы.
   * @param fixtures Подготовленные участники кейса и текст ожидаемого результата.
   */
  static async checkReplaceKeepsMaps({
    adminReplaceOverridesMapsPage: page,
    expectedResult,
  }: AdminReplaceOverridesMapsFixtures): Promise<void> {
    const { admin, recipient } = page;

    // Шаг 1: кнопка 3dot на странице config_1.
    await admin.click(admin.configurationMenuButton);
    await admin.checkVisibility(admin.replaceOption, data.expected.dropdown);

    // Шаги 2–6: "Replace configuration" → файл замены → Next в окнах 1–4 → "Confirm".
    await admin.click(admin.replaceOption);
    await admin.submitReplacement();
    const replacedId = admin.knownReplacedConfigurationId;
    for (const actor of ['profile', 'copy'] as const) {
      const profile = await page.readProfile(page.getActorProfileId(actor));
      await page.checkEqual(
        profile.ecmConfigFile?.id,
        replacedId,
        `ECM-конфигурация актёра "${actor}" после замены`,
        data.expected.overrides,
      );
    }

    // Шаги 7–8: profile_1 и копия под техником A, шара под техником B.
    await page.checkActorReparsed('profile', page, data.expected.maps);
    await page.checkActorReparsed('copy', page, data.expected.maps);
    await page.checkActorReparsed('share', recipient, expectedResult);
  }
}
