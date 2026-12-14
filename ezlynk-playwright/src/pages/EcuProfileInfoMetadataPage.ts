import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_CREATION as creation } from '../testdata/ecuProfileCreation.js';
import { ECU_PROFILE_INFO_METADATA as data } from '../testdata/ecuProfileInfoMetadata.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';

type InfoMetadataFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileInfoMetadataFixtures.js').test>[2]
>[0];

/** Вкладка раздела ECU Profiles, в которой лежит профиль. */
type ProfileFolder = 'public' | 'draft';

/** Модуль ECU-профиля. */
type ProfileModule = 'ECM' | 'TCM';

/** Профиль из ответа GET /api/ECUProfile/<id>: поля, по которым сверяется вкладка INFO. */
type ProfileBody = {
  id?: number;
  isDraft?: boolean;
  isGeneric?: boolean;
  added?: string;
  updated?: string;
  rate?: { name?: string; description?: string | null } | null;
  ecmConfigFile?: { type?: string } | null;
  tcmConfigFile?: { type?: string } | null;
  calIdEntity?: {
    calId?: string;
    yearRange?: { value?: string };
    modelRange?: { name?: string };
    engine?: { name?: string };
  } | null;
};

/** Профили кейса, найденные по имени или созданные в Preconditions. */
type CaseProfiles = {
  original: number;
  derivedCopy: number;
  derivative: number;
  oem: number;
  oemFolder: ProfileFolder;
  otherOwner: number;
  draft: number;
};

/**
 * Экранирует спецсимволы регулярного выражения в тексте.
 * @param text Исходный текст.
 * @returns Текст для вставки в RegExp.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @param flags Флаги регулярного выражения.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`, flags);
}

/**
 * Проверяет, что профиль создан этим прогоном кейса (имя кейса с меткой текущего прогона).
 * @param name Имя профиля на стенде.
 * @returns true для собственных профилей прогона.
 */
function isOwnCaseProfile(name: string): boolean {
  return isRunName(name) && [data.derivativeName, data.sourceName, data.oemName].includes(name);
}

/**
 * Вкладка "INFO" ECU-профилей кейса AA-900330-001 и подготовка: производный профиль удалённого
 * оригинала (копия копии из ECU Editor) и ECM-only OEM-профиль.
 */
export class EcuProfileInfoMetadataPage extends EcuProfileCreationPage {
  private sessionReady = false;

  private caseProfiles: CaseProfiles | undefined;

  /**
   * Возвращает профили кейса, подготовленные в Preconditions.
   * @returns Идентификаторы профилей кейса.
   */
  get profiles(): CaseProfiles {
    if (!this.caseProfiles) throw new Error('Профили кейса AA-900330 не подготовлены');
    return this.caseProfiles;
  }

  /**
   * Находит компонент вкладки INFO профиля.
   * @returns Локатор app-ecu-profile-info.
   */
  get infoRoot(): Locator {
    return this.page.locator('app-ecu-profile-info');
  }

  /**
   * Находит подписи всех полей вкладки INFO в порядке отображения.
   * @returns Локатор app-pair-key.
   */
  get infoPairKeys(): Locator {
    return this.infoRoot.locator('app-pair app-pair-key');
  }

  /**
   * Находит поле вкладки INFO по подписи.
   * @param label Подпись поля.
   * @returns Локатор app-pair.
   */
  getInfoPair(label: RegExp): Locator {
    return this.infoRoot
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: label }) });
  }

  /**
   * Находит значение поля вкладки INFO по подписи.
   * @param label Подпись поля.
   * @returns Локатор app-pair-content.
   */
  getInfoValue(label: RegExp): Locator {
    return this.getInfoPair(label).locator('app-pair-content');
  }

  /**
   * Находит строки поля "Profile type".
   * @returns Локатор строк типа модуля.
   */
  get typeRows(): Locator {
    return this.page.locator('div.type-row');
  }

  /**
   * Находит строку "Profile type" с плашкой модуля.
   * @param module Модуль плашки.
   * @returns Локатор строки типа модуля.
   */
  getTypeRow(module: ProfileModule): Locator {
    return this.typeRows.filter({
      has: this.page.locator('app-badge', { hasText: formatExactText(module) }),
    });
  }

  /**
   * Находит видимую подпись контрола "Auto Share with vehicles".
   * @returns Локатор подписи переключателя.
   */
  get autoShareLabel(): Locator {
    return this.page.locator('app-autoshare-switch label');
  }

  /**
   * Находит блок заметки вкладки INFO по суффиксу test-id.
   * @param key Ключ поля: description, addInfo или releaseNotes.
   * @returns Локатор блока заметки.
   */
  getNoteBox(key: string): Locator {
    return this.page.locator(`.textarea__content[test-id$="_ecuProfile_${key}"]`);
  }

  /**
   * Находит кнопку с именем профиля в шапке ECU Editor.
   * @param name Имя открытого в редакторе профиля.
   * @returns Локатор кнопки меню профиля.
   */
  getEditorMenuToggle(name: string): Locator {
    return this.page
      .locator(data.editor.menuToggle)
      .filter({ hasText: new RegExp(formatRegExpLiteral(name)) });
  }

  /**
   * Находит опцию открытого меню профиля ECU Editor.
   * @param option Текст опции.
   * @returns Локатор пункта меню.
   */
  getEditorMenuItem(option: string): Locator {
    return this.page.locator(data.editor.menuItems).filter({ hasText: formatExactText(option) });
  }

  /**
   * Находит вариант "Yes" поля "Is this file OEM?" блока ECM.
   * @returns Локатор переключателя.
   */
  get ecmOemYesRadio(): Locator {
    return this.ecmUploadBlock.locator('.oem app-radio').filter({ hasText: data.oemYes });
  }

  /**
   * Читает все профили папки Cal ID из API одним запросом: таблица грузит их страницами по 15
   * штук, и общий профиль может не попасть в первую страницу.
   * @param folder Вкладка PUBLIC или DRAFT.
   * @returns Идентификаторы и имена профилей папки.
   */
  async readFolderProfiles(folder: ProfileFolder): Promise<{ id: number; name: string }[]> {
    const path = `${data.api.folderList}${folder}/${data.calId}?${data.api.allProfilesQuery}`;
    return test.step(`Прочитать профили папки [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status} для ${url}`);
        const body = (await response.json()) as { profiles?: { id: number; name: string }[] };
        return (body.profiles ?? []).map(({ id, name }) => ({ id, name }));
      }, path));
  }

  /**
   * Скачивает ECM-файл "AAT-REAL ECMTCM 1" для OEM-профиля. Как базовый метод, но id профиля берётся
   * из полного списка API: в первой странице таблицы PUBLIC (15 строк) профиля может не быть.
   */
  override async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const sourceId = await this.findProfileId('public', creation.sourceProfileName);
    await this.openRoute(`${creation.routes.publicFolder}/profile/${sourceId}/files`);
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: creation.ecmCalibrationBlock }),
    });
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, creation.testPassword, { sensitive: true });
    this.ecmDownload = await this.confirmDownload(
      creation.api.passwordSecret,
      creation.fileTransferTimeoutMs,
    );
    await this.checkPattern(
      this.ecmDownload.suggestedFilename(),
      new RegExp(`${formatRegExpLiteral(creation.ecmFileName)}$`),
      'имя скачанного ECM-файла',
    );
  }

  /**
   * Находит id профиля папки Cal ID по точному имени; имя должно встречаться ровно один раз.
   * @param folder Вкладка PUBLIC или DRAFT.
   * @param name Имя профиля.
   * @returns Идентификатор профиля.
   */
  async findProfileId(folder: ProfileFolder, name: string): Promise<number> {
    const profiles = await this.readFolderProfiles(folder);
    const matches = profiles.filter((profile) => profile.name === name);
    const [match] = matches;
    if (!match || matches.length !== 1)
      throw new Error(`Профиль "${name}" найден в ${folder} ${data.calId} ${matches.length} раз`);
    return match.id;
  }

  /**
   * Открывает меню профиля в ECU Editor и выбирает опцию. Редактор теряет клик по кнопке, пока не
   * загрузился, поэтому кнопка нажимается повторно, только пока опция не видна.
   * @param name Имя открытого в редакторе профиля.
   * @param option Текст опции меню.
   */
  async selectEditorMenuOption(name: string, option: string): Promise<void> {
    const toggle = this.getEditorMenuToggle(name).first();
    const item = this.getEditorMenuItem(option);
    await test.step(`Дождаться меню профиля в ECU Editor [профиль=${name}]`, () =>
      toggle.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
    await test.step(`Открыть меню профиля в ECU Editor [опция=${option}]`, () =>
      expect(async () => {
        if (!(await item.isVisible())) await toggle.click();
        await item.waitFor({ state: 'visible', timeout: data.menuRetryTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
    await this.click(item);
  }

  /**
   * Извлекает id профиля из пути ECU Editor.
   * @param pathname Путь страницы.
   * @returns Идентификатор профиля либо undefined, если путь не редактора.
   */
  parseEditorId(pathname: string): number | undefined {
    const match = /^\/wp\/ecueditor\/(\d+)/.exec(pathname);
    return match?.[1] ? Number(match[1]) : undefined;
  }

  /**
   * Создаёт копию профиля через меню ECU Editor и возвращает её id из адреса редактора, на который
   * приложение переходит после "Create".
   * @param fromId Идентификатор копируемого профиля.
   * @param fromName Имя копируемого профиля.
   * @param option "Create editable copy" для public, "Create a copy" для draft.
   * @param name Имя создаваемой копии.
   * @returns Идентификатор копии.
   */
  async createEditorCopy(
    fromId: number,
    fromName: string,
    option: string,
    name: string,
  ): Promise<number> {
    await this.openRoute(`${data.routes.editor}${fromId}`);
    await this.selectEditorMenuOption(fromName, option);
    // Хост окна копирования нулевого размера: ждём поле имени внутри него.
    const nameInput = this.page.locator(`${data.editor.copyModal} input[formcontrolname="name"]`);
    await this.waitFor(nameInput);
    await this.fill(nameInput, name);
    await this.checkValue(nameInput, name);
    await this.click(this.getModalButton(data.editor.copyModal, data.editor.createButton));
    await test.step(`Дождаться ECU Editor копии [путь=${data.routes.editor}, копия=${name}]`, () =>
      this.page.waitForURL(
        (url) => {
          const copyId = this.parseEditorId(url.pathname);
          return copyId !== undefined && copyId !== fromId;
        },
        { timeout: data.editorTimeoutMs },
      ));
    const id = this.parseEditorId(new URL(this.page.url()).pathname);
    if (id === undefined || id === fromId)
      throw new Error(`Неожиданный адрес ECU Editor копии: ${this.page.url()}`);
    return id;
  }

  /**
   * Создаёт ECM-only OEM-профиль через "Add ECU Profile" строки Cal ID таблицы PUBLIC. При OEM-файле
   * шага "Create as" нет: "Create" на "4. Add details".
   * @returns Идентификатор профиля и вкладка, в которую он попал.
   */
  async createOemProfile(): Promise<{ id: number; folder: ProfileFolder }> {
    await this.openPublicCalIdTable();
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.checkText(this.activeTitle, data.stepTitles.review);
    await this.waitForMapConfigs();
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.name);
    await this.fill(this.activeStep.locator('input[formcontrolname="name"]'), data.oemName);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    await this.selectEcmFile();
    await this.click(this.ecmOemYesRadio.locator('label'));
    await this.checkClass(this.ecmOemYesRadio.locator('.dot'), /\bchecked\b/);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.details);
    const created = this.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание OEM-профиля принято стендом');
    const body = (await response.json()) as { id?: number; isDraft?: boolean };
    if (typeof body.id !== 'number') throw new Error('В ответе создания OEM-профиля нет id');
    await this.checkEqual(body.isDraft, false, 'OEM-профиль создан public');
    return { id: body.id, folder: 'public' };
  }

  /**
   * Удаляет из PUBLIC и DRAFT профили кейса текущего прогона (isRunName) через 3dot → "Delete".
   */
  async deleteInfoCaseProfiles(): Promise<void> {
    if (!this.sessionReady) return;
    for (const folder of ['draft', 'public'] as const) {
      const own = (await this.readFolderProfiles(folder)).filter((profile) =>
        isOwnCaseProfile(profile.name),
      );
      for (const profile of own) await this.deleteProfileFromInfo(profile.id, folder);
      const left = (await this.readFolderProfiles(folder)).filter((profile) =>
        isOwnCaseProfile(profile.name),
      );
      await this.checkEqual(left.length, 0, `профили прогона удалены из ${folder}`);
    }
  }

  /**
   * Удаляет профиль через 3dot → "Delete" на его вкладке INFO и кнопку "Delete" окна "DELETE 1 ITEM".
   * Таблица папки подгружает строки страницами, поэтому строки своего профиля в ней может не быть.
   * @param id Идентификатор профиля.
   * @param folder Вкладка, в которой лежит профиль.
   */
  async deleteProfileFromInfo(id: number, folder: ProfileFolder): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${route}/profile/${id}/info`);
    const menu = this.page.locator(data.infoMenu.button);
    await test.step(`Дождаться кнопки 3dot вкладки INFO [профиль=${id}]`, () =>
      menu.waitFor({ state: 'visible', timeout: data.infoTimeoutMs }));
    await this.click(menu);
    await this.click(
      this.page
        .locator(data.infoMenu.items)
        .filter({ hasText: formatExactText(creation.deleteOption) }),
    );
    await this.checkText(this.deleteModalTitle, creation.deleteModalTitle);
    const deleted = this.startSlowResponseWait(
      creation.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === creation.api.deleteItems,
      creation.deleteTimeoutMs,
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, `удаление профиля ${id} принято стендом`);
  }

  /**
   * Удаляет промежуточный черновик "AA-900330 source" через 3dot → "Delete" на вкладке DRAFT.
   * @param sourceId Идентификатор промежуточного черновика.
   */
  async deleteSourceDraft(sourceId: number): Promise<void> {
    await this.deleteProfileFromInfo(sourceId, 'draft');
  }

  /**
   * Выполняет Preconditions: вход техником A, производный профиль удалённого оригинала, ECM-only
   * OEM-профиль и id профилей кейса.
   */
  async prepareInfoMetadataCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    const original = await this.findProfileId('public', data.originalName);
    const otherOwner = await this.findProfileId('public', data.otherOwnerName);
    const derivedCopy = await this.findProfileId('draft', data.derivedCopyName);
    const draft = await this.findProfileId('draft', data.draftName);
    const { publicCopyOption, draftCopyOption } = data.editor;
    const sourceId = await this.createEditorCopy(
      original,
      data.originalName,
      publicCopyOption,
      data.sourceName,
    );
    const derivative = await this.createEditorCopy(
      sourceId,
      data.sourceName,
      draftCopyOption,
      data.derivativeName,
    );
    await this.deleteSourceDraft(sourceId);
    await this.saveEcmFile();
    const oem = await this.createOemProfile();
    this.caseProfiles = {
      original,
      derivedCopy,
      derivative,
      oem: oem.id,
      oemFolder: oem.folder,
      otherOwner,
      draft,
    };
  }

  /**
   * Открывает вкладку INFO профиля и возвращает ответ GET /api/ECUProfile/<id>.
   * @param id Идентификатор профиля.
   * @param folder Вкладка, в которой лежит профиль.
   * @param name Имя профиля для ожидания хлебных крошек.
   * @returns Данные профиля из API.
   */
  async openProfileInfo(id: number, folder: ProfileFolder, name: string): Promise<ProfileBody> {
    const apiPath = `${data.api.profile}${id}`;
    const loaded = this.startSlowResponseWait(
      apiPath,
      (response: Response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === apiPath &&
        response.ok(),
      data.infoTimeoutMs,
    );
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${route}/profile/${id}/info`);
    const body = (await (await loaded()).json()) as ProfileBody;
    await this.waitFor(this.breadcrumbLast.filter({ hasText: formatExactText(name) }));
    await this.waitFor(this.getInfoPair(data.labels.source));
    // Контрол Auto Share рисуется вместе с полем "Rate": без него проверка отсутствия была бы пустой.
    await this.waitFor(this.getInfoPair(data.labels.rate).locator('app-rate-label-name').first());
    return body;
  }

  /**
   * Формирует шаблон даты INFO "M/D/YY h:mm:ss AM|PM" из времени UTC API в часовом поясе браузера.
   * @param value Время из API.
   * @returns Регулярное выражение отображаемой даты.
   */
  async formatInfoDatePattern(value: string | undefined): Promise<RegExp> {
    if (!value) return /^\s*нет даты в ответе API\s*$/;
    const parts = await this.page.evaluate((raw) => {
      const utc = /(?:Z|[+-]\d\d:?\d\d)$/i.test(raw) ? raw : `${raw}Z`;
      const date = new Date(utc);
      const hours = date.getHours();
      const [year, minutes, seconds] = [
        date.getFullYear() % 100,
        date.getMinutes(),
        date.getSeconds(),
      ].map((part) => String(part).padStart(2, '0'));
      return {
        day: `${date.getMonth() + 1}/${date.getDate()}/${year}`,
        time: `${hours % 12 || 12}:${minutes}:${seconds}`,
        meridiem: hours < 12 ? 'AM' : 'PM',
      };
    }, value);
    return new RegExp(`^\\s*${parts.day},?\\s+${parts.time}\\s*${parts.meridiem}\\s*$`);
  }

  /**
   * Проверяет 1.1: название профиля и поля INFO, включая блоки заметок.
   * @param name Ожидаемое название профиля.
   * @param expectedResult Пункт Expected results.
   */
  async checkInfoFields(name: string, expectedResult: string): Promise<void> {
    const { labels } = data;
    const keys = [
      labels.calId,
      labels.source,
      labels.profileType,
      labels.added,
      labels.lastUpdated,
      labels.rate,
    ];
    await this.recordCheck(
      `Проверить поля вкладки INFO [профиль=${name}]`,
      async () => {
        await expect.soft(this.breadcrumbLast).toHaveText(formatExactText(name));
        for (const key of keys) await expect.soft(this.getInfoPair(key)).toBeVisible();
        for (const note of data.notes) {
          await expect.soft(this.infoRoot.getByText(note.title).first()).toBeVisible();
          await expect.soft(this.getNoteBox(note.key)).toBeVisible();
        }
      },
      expectedResult,
    );
  }

  /**
   * Проверяет 1.2: Cal ID и отдельной строкой годы, модель и двигатель из calIdEntity.
   * @param body Профиль из API.
   * @param expectedResult Пункт Expected results.
   */
  async checkCalId(body: ProfileBody, expectedResult: string): Promise<void> {
    const entity = body.calIdEntity;
    const friendly = [entity?.yearRange?.value, entity?.modelRange?.name, entity?.engine?.name];
    const pattern = new RegExp(
      `^\\s*${friendly.map((part) => formatRegExpLiteral(part ?? '<нет в API>')).join('\\s+')}\\s*$`,
    );
    const value = this.getInfoValue(data.labels.calId);
    await this.recordCheck(
      `Проверить поле Cal ID [calId=${data.calId}]`,
      async () => {
        await expect.soft(value.locator('.cal-id-text')).toHaveText(formatExactText(data.calId));
        await expect.soft(value.locator('.cal-id-friendly-text')).toHaveText(pattern);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет 1.3: "Source" = "Original", "Added" и "Last updated" — время added/updated из API.
   * @param body Профиль из API.
   * @param expectedResult Пункт Expected results.
   */
  async checkSourceAndDates(body: ProfileBody, expectedResult: string): Promise<void> {
    const added = await this.formatInfoDatePattern(body.added);
    const updated = await this.formatInfoDatePattern(body.updated);
    await this.recordCheck(
      `Проверить источник и даты профиля [added=${added}, updated=${updated}]`,
      async () => {
        await expect
          .soft(this.getInfoValue(data.labels.source))
          .toHaveText(data.sourceTexts.original);
        await expect.soft(this.getInfoValue(data.labels.added)).toHaveText(added);
        await expect.soft(this.getInfoValue(data.labels.lastUpdated)).toHaveText(updated);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет строки "Profile type": по одной на модуль, с текстом типа и плашкой модуля строки.
   * @param modules Модули профиля.
   * @param typeText Ожидаемый текст типа строки.
   * @param expectedResult Пункт Expected results.
   */
  async checkTypeRows(
    modules: readonly ProfileModule[],
    typeText: RegExp,
    expectedResult: string,
  ): Promise<void> {
    await this.recordCheck(
      `Проверить строки Profile type [модули=${modules.join('+')}, тип=${typeText}]`,
      async () => {
        await expect.soft(this.typeRows).toHaveCount(modules.length);
        for (const module of modules) {
          const row = this.getTypeRow(module);
          await expect.soft(row).toHaveCount(1);
          await expect.soft(row.locator('app-ecu-profile-type')).toHaveText(typeText);
        }
      },
      expectedResult,
    );
  }

  /**
   * Проверяет 1.5: поля типов конфигурации ECM и TCM по ecmConfigFile.type и tcmConfigFile.type.
   * @param body Профиль из API.
   * @param expectedResult Пункт Expected results.
   */
  async checkConfigurationTypes(body: ProfileBody, expectedResult: string): Promise<void> {
    const configs = [
      { label: data.labels.ecmConfiguration, type: body.ecmConfigFile?.type },
      { label: data.labels.tcmConfiguration, type: body.tcmConfigFile?.type },
    ];
    await this.recordCheck(
      `Проверить типы конфигурации [ECM=${configs[0]?.type}, TCM=${configs[1]?.type}]`,
      async () => {
        // У собственного профиля с ECM и TCM хотя бы одна конфигурация выбрана владельцем.
        expect
          .soft(
            configs.some(({ type }) => type),
            'конфигурация профиля в API',
          )
          .toBe(true);
        for (const { label, type } of configs) {
          const value = this.getInfoValue(label);
          if (type) {
            expect.soft(type, 'тип конфигурации в API').toMatch(data.configurationTypes);
            await expect.soft(value).toHaveText(formatExactText(type));
            await expect.soft(value).toHaveText(data.configurationTypes);
          } else await expect.soft(this.getInfoPair(label)).toHaveCount(0);
        }
      },
      expectedResult,
    );
  }

  /**
   * Проверяет 1.6: рейт-тег и описание из API, "Auto Share with vehicles" = YES/NO по isGeneric.
   * @param body Профиль из API.
   * @param expectedResult Пункт Expected results.
   */
  async checkRateAndAutoShare(body: ProfileBody, expectedResult: string): Promise<void> {
    const rate = this.getInfoValue(data.labels.rate);
    const autoShare = body.isGeneric ? data.autoShare.on : data.autoShare.off;
    await this.recordCheck(
      `Проверить рейт-тег и Auto Share [rate=${body.rate?.name}, autoShare=${autoShare}]`,
      async () => {
        await expect
          .soft(rate.locator('app-rate-label-name').first())
          .toHaveText(formatExactText(body.rate?.name ?? '<нет рейт-тега в API>'));
        await expect
          .soft(rate.locator('app-rate-label-description').first())
          .toHaveText(
            body.rate?.description
              ? formatExactText(body.rate.description)
              : /^\s*нет описания рейт-тега в API\s*$/,
          );
        // Положительный контроль локатора: на собственном public-профиле контрол есть (иначе 5.1 пуста).
        await expect.soft(this.autoShareLabel).toHaveCount(1);
        // DOM-текст строчный, заглавные буквы делает CSS.
        await expect.soft(this.autoShareLabel).toHaveText(formatExactText(autoShare, 'i'));
      },
      expectedResult,
    );
  }

  /**
   * Проверяет 2.1 для копии существующего оригинала: ссылка "Derivative of <оригинал>" на его INFO.
   * @param originalId Идентификатор оригинала.
   * @param expectedResult Пункт Expected results.
   */
  async checkOriginalSourceLink(originalId: number, expectedResult: string): Promise<void> {
    const source = this.getInfoValue(data.labels.source);
    const link = source.locator('app-ecu-profile-source a.source-link');
    await this.recordCheck(
      `Проверить ссылку на оригинал [профиль=${data.derivedCopyName}, оригинал=${originalId}]`,
      async () => {
        await expect
          .soft(source)
          .toHaveText(
            new RegExp(
              `${data.sourceTexts.derivativePrefix.source}${formatRegExpLiteral(data.originalName)}\\s*$`,
            ),
          );
        await expect.soft(link).toHaveText(formatExactText(data.originalName));
        await expect
          .soft(link)
          .toHaveAttribute(
            'href',
            new RegExp(`${data.routes.publicFolder}/profile/${originalId}/info$`),
          );
      },
      expectedResult,
    );
  }

  /**
   * Проверяет 2.1 для копии удалённого оригинала: текст "Derivative of a deleted ECU profile" без ссылки.
   * @param expectedResult Пункт Expected results.
   */
  async checkDeletedSource(expectedResult: string): Promise<void> {
    const source = this.getInfoValue(data.labels.source);
    await this.recordCheck(
      `Проверить источник копии удалённого профиля [профиль=${data.derivativeName}]`,
      async () => {
        await expect.soft(source).toHaveText(data.sourceTexts.deleted);
        await expect.soft(source.locator('a.source-link')).toHaveCount(0);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет отсутствие полей типов конфигурации на вкладке INFO.
   * @param expectedResult Пункт Expected results.
   */
  async checkNoConfigurationTypes(expectedResult: string): Promise<void> {
    await this.recordCheck(
      `Проверить отсутствие типов конфигурации [поле=${data.labels.anyConfiguration}]`,
      async () => {
        await expect.soft(this.getInfoPair(data.labels.anyConfiguration)).toHaveCount(0);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет 4.1: поле "Owner" между "Cal ID" и "Source" с компанией владельца.
   * @param expectedResult Пункт Expected results.
   */
  async checkOwnerField(expectedResult: string): Promise<void> {
    const order = [data.labels.calId, data.labels.owner, data.labels.source];
    await this.recordCheck(
      `Проверить поле Owner [порядок=${data.ownerOrder.join('|')}]`,
      async () => {
        // "Cal ID" — первое поле INFO, за ним "Owner" и "Source"; проверка с повторами.
        for (const [index, label] of order.entries())
          await expect.soft(this.infoPairKeys.nth(index)).toHaveText(label);
        await expect.soft(this.getInfoValue(data.labels.owner)).toHaveText(data.otherOwnerCompany);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет 4.2: плашка рейт-тега без описания и без полей типов конфигурации.
   * @param expectedResult Пункт Expected results.
   */
  async checkRateWithoutDescription(expectedResult: string): Promise<void> {
    const rate = this.getInfoValue(data.labels.rate);
    await this.recordCheck(
      `Проверить рейт-тег без описания [профиль=${data.otherOwnerName}]`,
      async () => {
        await expect.soft(rate.locator('app-rate-label-name').first()).toBeVisible();
        await expect.soft(rate.locator('app-rate-label-description:visible')).toHaveCount(0);
        await expect.soft(this.getInfoPair(data.labels.anyConfiguration)).toHaveCount(0);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет 5.1: контрол "Auto Share with vehicles" не отображается.
   * @param expectedResult Пункт Expected results.
   */
  async checkAutoShareAbsent(expectedResult: string): Promise<void> {
    await this.recordCheck(
      `Проверить отсутствие Auto Share [профиль=${data.draftName}]`,
      async () => {
        await expect.soft(this.page.locator('app-autoshare-switch label:visible')).toHaveCount(0);
      },
      expectedResult,
    );
  }

  /**
   * Сценарий AA-900330-001: вкладка "INFO" показывает метаданные по владельцу, источнику, модулям
   * и конфигурациям у собственного, производных, OEM, чужого и draft-профиля.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkInfoMetadata({
    infoMetadataPage: page,
    expectedResult,
  }: InfoMetadataFixtures): Promise<void> {
    const { expected } = data;
    const ids = page.profiles;

    // Шаг 1: INFO собственного оригинала "AAT-REAL ECMTCM public".
    const original = await page.openProfileInfo(ids.original, 'public', data.originalName);
    await page.checkInfoFields(data.originalName, expected.fields);
    await page.checkCalId(original, expected.calId);
    await page.checkSourceAndDates(original, expected.sourceDates);
    await page.checkTypeRows(
      data.originalModules,
      data.typeTexts.proprietary,
      expected.proprietaryTypes,
    );
    await page.checkConfigurationTypes(original, expected.configurationTypes);
    await page.checkRateAndAutoShare(original, expected.rateAutoShare);

    // Шаг 2: INFO "AAT-REAL AA-900675 copy", затем "AA-900330 derivative".
    await page.openProfileInfo(ids.derivedCopy, 'draft', data.derivedCopyName);
    await page.checkOriginalSourceLink(ids.original, expected.derivativeSource);
    await page.openProfileInfo(ids.derivative, 'draft', data.derivativeName);
    await page.checkDeletedSource(expected.derivativeSource);

    // Шаг 3: INFO OEM-профиля "AA-900330 OEM" (только ECM).
    await page.openProfileInfo(ids.oem, ids.oemFolder, data.oemName);
    await page.checkTypeRows(['ECM'], data.typeTexts.oem, expected.oemTypes);
    await page.checkNoConfigurationTypes(expected.oemNoConfiguration);

    // Шаг 4: INFO "AAT-REAL B rated" техника B.
    await page.openProfileInfo(ids.otherOwner, 'public', data.otherOwnerName);
    await page.checkOwnerField(expected.ownerField);
    await page.checkRateWithoutDescription(expected.otherOwnerRate);

    // Шаг 5: INFO draft-профиля "AAT-REAL AA-900676 copy".
    await page.openProfileInfo(ids.draft, 'draft', data.draftName);
    await page.checkAutoShareAbsent(expectedResult);
  }
}
