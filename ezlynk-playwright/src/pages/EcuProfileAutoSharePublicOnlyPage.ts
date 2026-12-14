import { test, type Locator } from '@playwright/test';
import {
  ECU_PROFILE_AUTO_SHARE_PUBLIC_ONLY as data,
  type AutoShareFolder,
} from '../testdata/ecuProfileAutoSharePublicOnly.js';
import { isRunName } from '../testdata/runData.js';
import { SwitchCustomConfigCreator } from './SwitchCustomConfigCreator.js';

type AutoSharePublicOnlyFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAutoSharePublicOnlyFixtures.js').test>[2]
>[0];

/** Профиль из списка корня Cal ID. */
type ListedProfile = { id: number; name: string };

/** Собственная копия кейса: id и вкладка, на которой она сейчас лежит. */
type CaseCopy = { id: number; folder: AutoShareFolder };

/**
 * Вкладка "INFO" ECU-профилей Cal ID F_SUPERDUTY_1112_67LCA: контрол "Auto Share with vehicles" есть у public-профилей
 * (выключенный у "AAT-REAL ECMTCM public", включённый у собственной public-копии "AAT-REAL pub 5") и отсутствует
 * у draft-профиля "AAT-REAL AA-900675 copy" (AA-900333-001).
 */
export class EcuProfileAutoSharePublicOnlyPage extends SwitchCustomConfigCreator {
  /** Id профилей кейса по имени; заполняются подготовкой из API списков. */
  private readonly caseProfileIds = new Map<string, number>();

  /** Собственная копия "AAT-REAL pub 5" текущего прогона. */
  private caseCopy?: CaseCopy;

  /**
   * Находит контрол "Auto Share with vehicles" на вкладке "INFO".
   * @returns Локатор компонента переключателя.
   */
  get autoShareSwitch(): Locator {
    return this.page.locator('app-autoshare-switch');
  }

  /**
   * Находит подпись состояния контрола "Auto Share with vehicles".
   * @returns Локатор подписи переключателя.
   */
  get autoShareLabel(): Locator {
    return this.autoShareSwitch.locator('app-text-switch label');
  }

  /**
   * Находит поле "Rate" карточки вкладки "INFO" (признак, что карточка дорисована).
   * @returns Локатор пары "ключ — значение".
   */
  get infoReadyField(): Locator {
    return this.page.locator('app-pair-key').filter({ hasText: data.infoReadyLabel }).first();
  }

  /**
   * Возвращает id профиля кейса, сохранённый подготовкой.
   * @param name Имя профиля.
   * @returns Идентификатор профиля.
   */
  readCaseProfileId(name: string): number {
    const id = this.caseProfileIds.get(name);
    if (id === undefined)
      throw new Error(`Данные кейса: нет профиля "${name}" в Cal ID ${data.calId}`);
    return id;
  }

  /**
   * Возвращает собственную копию кейса.
   * @returns Id и вкладка копии.
   */
  readCaseCopy(): CaseCopy {
    if (!this.caseCopy) throw new Error(`Копия "${data.copyName}" не создана подготовкой`);
    return this.caseCopy;
  }

  /**
   * Читает профили корня Cal ID через API списка с увеличенным тайм-аутом (стенд отвечает 40–80 с).
   * @param folder PUBLIC или DRAFT.
   * @returns Профили корня Cal ID.
   */
  async readFolderProfiles(folder: AutoShareFolder): Promise<ListedProfile[]> {
    const path = data.api.buildList(folder);
    return test.step(`Прочитать список профилей [путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.page.url()).href, {
        timeout: data.listTimeoutMs,
      });
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return ((await response.json()) as { profiles?: ListedProfile[] }).profiles ?? [];
    });
  }

  /**
   * Запоминает id профиля стенда по точному имени (имя должно быть единственным).
   * @param profiles Профили корня Cal ID.
   * @param name Имя профиля.
   */
  saveStandProfileId(profiles: ListedProfile[], name: string): void {
    const matches = profiles.filter((profile) => profile.name === name);
    const [match] = matches;
    if (matches.length !== 1 || !match)
      throw new Error(
        `Данные кейса: профилей "${name}" в Cal ID ${data.calId} — ${matches.length}, нужен 1`,
      );
    this.caseProfileIds.set(name, match.id);
  }

  /**
   * Проверяет через API профиля, что автошара public-профиля стенда выключена (данные кейса).
   * @param name Имя профиля.
   */
  async validateAutoShareOff(name: string): Promise<void> {
    const path = data.api.buildProfile(this.readCaseProfileId(name));
    await test.step(`Проверить данные кейса [профиль=${name}, путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.page.url()).href, {
        timeout: data.listTimeoutMs,
      });
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      const { isGeneric } = (await response.json()) as { isGeneric?: boolean };
      if (isGeneric !== false)
        throw new Error(`Данные кейса: у "${name}" автошара включена (isGeneric=${isGeneric})`);
    });
  }

  /**
   * Открывает вкладку "INFO" профиля по маршруту и дожидается поля "Rate" карточки.
   * @param folder PUBLIC или DRAFT.
   * @param id Идентификатор профиля.
   */
  async openProfileInfoTab(folder: AutoShareFolder, id: number): Promise<void> {
    const route = data.routes.buildInfo(folder, id);
    await this.openRoute(route);
    await this.checkUrl(this.page, new RegExp(`${route}(?:[?#].*)?$`));
    await test.step(`Дождаться карточки INFO [локатор=${this.infoReadyField}]`, () =>
      this.infoReadyField.waitFor({ timeout: data.infoTimeoutMs }));
  }

  /**
   * Удаляет профиль с его вкладки "INFO": 3dot → "Delete" → "Delete" в окне "DELETE 1 ITEM".
   * @param folder PUBLIC или DRAFT.
   * @param id Идентификатор профиля.
   */
  async deleteProfileFromInfoTab(folder: AutoShareFolder, id: number): Promise<void> {
    await this.openProfileInfoTab(folder, id);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.delete));
    await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.slowResponseTimeoutMs,
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.buttons.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, `удаление профиля ${id} принято стендом`);
  }

  /**
   * Удаляет из списка корня Cal ID копии кейса текущего прогона, оставшиеся от прошлого повтора.
   * @param folder PUBLIC или DRAFT.
   * @param profiles Профили корня Cal ID.
   */
  async deleteLeftoverCopies(folder: AutoShareFolder, profiles: ListedProfile[]): Promise<void> {
    const leftovers = profiles.filter(
      (profile) => profile.name === data.copyName && isRunName(profile.name),
    );
    for (const profile of leftovers) await this.deleteProfileFromInfoTab(folder, profile.id);
  }

  /**
   * Публикует draft-копию в корень PUBLIC Cal ID с её вкладки "INFO": 3dot → "Publish" → корень Cal ID
   * (выбран по умолчанию) → "Next" → "Publish" (файлы ECM и TCM отмечены по умолчанию).
   */
  async publishCopyFromInfo(): Promise<void> {
    const { id } = this.readCaseCopy();
    await this.openProfileInfoTab('draft', id);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.publish));
    const title = this.publishStep.locator('app-modal-title .title');
    await this.checkText(title, data.publishTitles.selectFolder);
    await this.checkClass(this.publishRootItem, data.selectedClass);
    await this.click(this.getPublishButton(data.buttons.next));
    const nextClickedAt = await this.page.evaluate(() => performance.now());
    await this.checkText(title, data.publishTitles.confirm);
    // Чекбоксы файлов шага подтверждения рисуются позже заголовка; до них "Publish" не реагирует.
    await this.waitFor(this.publishStep.locator('app-check-box input').first(), 'attached');
    await this.waitForButtonClickDelay(nextClickedAt);
    const publishPath = data.api.buildPublish(id);
    const published = this.startSlowResponseWait(
      publishPath,
      (response) =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === publishPath,
      data.slowResponseTimeoutMs,
    );
    await this.submitPublish(publishPath);
    const response = await published();
    await this.checkEqual(response.ok(), true, `публикация профиля ${id} принята стендом`);
    this.caseCopy = { id, folder: 'public' };
    await this.waitFor(this.publishWizard.first(), 'detached');
  }

  /**
   * Включает автошару public-копии на её вкладке "INFO": нажатие "OFF" ("NO" в кейсе) и ответ PUT .../Generic.
   */
  async enableCopyAutoShare(): Promise<void> {
    const { id, folder } = this.readCaseCopy();
    await this.openProfileInfoTab(folder, id);
    await this.checkText(this.autoShareLabel, data.autoShareOff);
    const switched = this.startSlowResponseWait(
      String(data.api.generic),
      (response) =>
        response.request().method() === 'PUT' &&
        data.api.generic.test(new URL(response.url()).pathname),
      data.slowResponseTimeoutMs,
    );
    await this.click(this.autoShareLabel);
    const response = await switched();
    await this.checkEqual(response.ok(), true, `включение автошары профиля ${id} принято стендом`);
    await this.checkText(this.autoShareLabel, data.autoShareOn);
  }

  /**
   * Выполняет Preconditions: вход техником A; id профилей кейса из списков PUBLIC и DRAFT; собственная public-копия
   * "AAT-REAL pub 5" с включённой автошарой; стартовая страница — папка Cal ID на вкладке PUBLIC.
   */
  async prepareAutoSharePublicOnly(): Promise<void> {
    await this.logIn();
    const publicProfiles = await this.readFolderProfiles('public');
    this.saveStandProfileId(publicProfiles, data.publicOffProfileName);
    this.saveStandProfileId(publicProfiles, data.templateProfileName);
    await this.validateAutoShareOff(data.publicOffProfileName);
    const draftProfiles = await this.readFolderProfiles('draft');
    this.saveStandProfileId(draftProfiles, data.draftProfileName);
    await this.deleteLeftoverCopies('public', publicProfiles);
    await this.deleteLeftoverCopies('draft', draftProfiles);
    const copyId = await this.copyProfileToDraft(
      this.readCaseProfileId(data.templateProfileName),
      data.copyName,
    );
    this.caseCopy = { id: copyId, folder: 'draft' };
    await this.publishCopyFromInfo();
    await this.enableCopyAutoShare();
    await this.openRoute(data.routes.buildFolder('public'));
  }

  /**
   * Выполняет Cleanup: удаляет собственную копию "AAT-REAL pub 5" текущего прогона с её вкладки "INFO".
   */
  async cleanUpAutoSharePublicOnly(): Promise<void> {
    if (this.page.isClosed() || !this.caseCopy) return;
    const { id, folder } = this.caseCopy;
    await this.deleteProfileFromInfoTab(folder, id);
    this.caseCopy = undefined;
  }

  /**
   * Сценарий AA-900333-001: вкладки "INFO" public-профиля с выключенной автошарой, public-профиля с включённой
   * автошарой и draft-профиля; контрол "Auto Share with vehicles" есть только у public-профилей.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAutoSharePublicOnly({
    autoSharePublicOnlyPage: page,
    expectedResult,
  }: AutoSharePublicOnlyFixtures): Promise<void> {
    // Шаг 1: открыть вкладку "INFO" public-профиля "AAT-REAL ECMTCM public" с выключенной автошарой.
    await page.openProfileInfoTab('public', page.readCaseProfileId(data.publicOffProfileName));

    // Проверка 1.1: контрол отображает выключенное состояние ("NO" в кейсе, "OFF" на стенде).
    await page.checkText(page.autoShareLabel, data.autoShareOff, data.expected.publicOff);

    // Шаг 2: открыть вкладку "INFO" public-профиля с включённой автошарой (копия "AAT-REAL pub 5").
    const copy = page.readCaseCopy();
    await page.openProfileInfoTab(copy.folder, copy.id);

    // Проверка 2.1: контрол отображает включённое состояние ("YES" в кейсе, "ON" на стенде).
    await page.checkText(page.autoShareLabel, data.autoShareOn, data.expected.publicOn);

    // Шаг 3: открыть вкладку "INFO" draft-профиля "AAT-REAL AA-900675 copy".
    await page.openProfileInfoTab('draft', page.readCaseProfileId(data.draftProfileName));

    // Проверка 3.1: контрол "Auto Share with vehicles" не отображается.
    await page.checkElementCount(page.autoShareSwitch, 0, expectedResult);
  }
}
