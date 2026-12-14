import { expect, test } from '@playwright/test';
import { z } from 'zod';
import { CLOUD_PIDS_RESTRICTED_CREATE_VALID as data } from '../testdata/cloudPidsRestrictedCreateValid.js';
import { CLOUD_PIDS_RESTRICTED_EDIT_VALID as common } from '../testdata/cloudPidsRestrictedEditValid.js';
import { CloudPidsRestrictedEditValidPage } from './CloudPidsRestrictedEditValidPage.js';

type CloudPidsRestrictedCreateValidFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedCreateValidFixtures.js').test>[2]
>[0];

/** Ответ последней версии restricted-конфигураций (версии нет, если конфигураций нет). */
const MAX_VERSION_SCHEMA = z.object({ version: z.number().int().nullable().optional() }).nullable();

/** Запись списка restricted-конфигураций после создания. */
const CREATED_SCHEMA = z.object({
  records: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
      privateComments: z.string().nullable().optional(),
      inProcessing: z.boolean().nullable().optional(),
    }),
  ),
});

/** Запись созданной restricted-конфигурации. */
type CreatedRecord = z.infer<typeof CREATED_SCHEMA>['records'][number];

/**
 * Вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps" в сессии администратора:
 * создание Restricted-конфигурации визардом "Add configuration" с действительным архивом.
 */
export class CloudPidsRestrictedCreateValidPage extends CloudPidsRestrictedEditValidPage {
  /** Идентификатор созданной конфигурации (0 — ещё не создана). */
  private createdId = 0;

  /**
   * Находит идентификаторы конфигураций с именем тестового архива этого варианта.
   * @returns Идентификаторы конфигураций.
   */
  async findCaseIds(): Promise<number[]> {
    const name = data.archive.name;
    return (await this.readRecords()).filter((record) => record.name === name).map(({ id }) => id);
  }

  /**
   * Удаляет конфигурации кейса после завершения их обработки (во время обработки удаление
   * недоступно).
   * @param ids Идентификаторы конфигураций.
   */
  async deleteCaseConfigurations(ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    try {
      await this.waitForProcessingFinished(data.archive.name, ({ id }) => ids.includes(id));
    } finally {
      await this.deleteConfigurations(ids);
    }
  }

  /**
   * Открывает вкладку "RESTRICTED"; разовый сетевой сбой загрузки (ERR_NETWORK_CHANGED)
   * повторяется.
   */
  override async openRestrictedTab(): Promise<void> {
    await test.step(`Открыть вкладку с повтором при сетевом сбое [путь=${common.routes.restrictedTab}]`, () =>
      expect(() => super.openRestrictedTab()).toPass({ timeout: data.tabOpenTimeoutMs }));
  }

  /**
   * Preconditions: вход администратором, логин "Available to" принят стендом, остатки прошлых
   * прогонов удалены, обработка на стенде не идёт, стартовая страница — вкладка "RESTRICTED".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRestrictedTab();
    await this.ensureRecipient(data.availableTo);
    await this.deleteCaseConfigurations(await this.findCaseIds());
    // Блокировка обработки общая для стенда: новая конфигурация обрабатывается, когда очередь пуста.
    await this.waitForProcessingFinished('все', () => true);
    await this.openRestrictedTab();
  }

  /**
   * Читает последнюю версию Restricted-конфигураций и вычисляет ожидаемое значение "VERSION".
   * @returns Последняя версия + 1 или 0, если конфигураций нет.
   */
  async readExpectedVersion(): Promise<number> {
    const response = MAX_VERSION_SCHEMA.parse(await this.readApi(data.api.maxExistingVersion));
    const version = response?.version;
    return version === null || version === undefined ? 0 : version + 1;
  }

  /** Шаг 1: нажимает "Add configuration" и ждёт окна "1. ADD RESTRICTED CONFIGURATION". */
  async openAddWizard(): Promise<void> {
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.fileStep);
    await this.checkTextContains(this.fileStep, data.texts.addStep1);
  }

  /**
   * Шаг 5: нажимает "Submit", ждёт создания и обновлённого списка с новой конфигурацией.
   * @returns Запись новой конфигурации из списка, загруженного приложением после создания.
   */
  async submitConfiguration(): Promise<CreatedRecord> {
    const name = data.archive.name;
    const created = this.waitForApi(common.api.restricted, 'POST');
    const listed = this.page.waitForResponse(
      async (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname.toLowerCase() === common.api.restricted &&
        response.ok() &&
        CREATED_SCHEMA.safeParse(await response.json().catch(() => null)).data?.records.some(
          (record) => record.name === name,
        ) === true,
      { timeout: common.pageLoadTimeoutMs },
    );
    listed.catch(() => undefined);
    await this.click(this.submitButton);
    await this.waitForOkResponse(created, 'POST создание restricted-конфигурации');
    const list = await this.waitForOkResponse(listed, 'GET список после создания');
    const record = CREATED_SCHEMA.parse(await list.json()).records.find(
      (item) => item.name === name,
    );
    if (!record) throw new Error(`Нет конфигурации ${name} в списке`);
    this.createdId = record.id;
    await this.waitFor(this.wizard, 'detached');
    return record;
  }

  /** Открывает визард "Edit" созданной конфигурации (3dot → "Edit") для чтения значений. */
  async openCreatedEditWizard(): Promise<void> {
    await this.openRowMenu(data.archive.name);
    const details = this.waitForApi(this.getDetailsPath(this.createdId));
    await this.click(this.editMenuItem);
    await this.waitForOkResponse(details, 'GET карточка restricted-конфигурации');
    await this.checkTextContains(this.fileStep, common.texts.editStep1);
    await this.waitFor(this.privateCommentsInput, 'attached');
  }

  /** Cleanup: удаляет созданную конфигурацию (вместе с загруженным архивом) после её обработки. */
  override async cleanCase(): Promise<void> {
    // Запросы API идут из страницы стенда: после сбоя страница может быть пустой.
    await this.openRestrictedTab();
    const ids = [
      ...new Set([...(await this.findCaseIds()), ...(this.createdId ? [this.createdId] : [])]),
    ];
    await this.deleteCaseConfigurations(ids);
  }

  /**
   * Сценарий AA-901278-001: создание Restricted-конфигурации с действительным архивом.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 5.2.
   */
  static async checkRestrictedConfigurationCreation({
    cloudPidsRestrictedCreateValidPage: page,
    expectedResult,
  }: CloudPidsRestrictedCreateValidFixtures): Promise<void> {
    const { archive, availableTo, privateComments } = data;
    // Шаг 1: "Add configuration".
    await page.openAddWizard();
    // Шаг 2: действительный архив в "CONFIGURATION FILE".
    await page.attachArchive(archive);
    const expectedVersion = await page.readExpectedVersion();
    await page.checkValue(page.versionInput, String(expectedVersion), data.expectedVersion);
    await page.checkValue(page.configurationNameInput, archive.name, data.expectedName);
    // Шаг 3: "Continue" без изменения "CONFIGURATION NAME" и "VERSION".
    await page.submitFileStep();
    await page.checkTextContains(page.detailsStep, data.texts.addStep2);
    // Шаг 4: "AVAILABLE TO" и "PRIVATE COMMENTS".
    await page.fillDetails({ name: archive.name, availableTo, privateComments });
    // Шаг 5: "Submit".
    const record = await page.submitConfiguration();
    // 5.1: новая конфигурация в обработке.
    await page.checkEqual(
      record.inProcessing,
      true,
      'Новая конфигурация в обработке',
      data.expectedProcessing,
    );
    await page.checkTextContains(
      page.findRow(archive.name),
      common.texts.processing,
      data.expectedProcessing,
    );
    // 5.2: "Available to" и "Private comments" созданной конфигурации равны значениям визарда.
    await page.checkEqual(
      record.privateComments,
      privateComments,
      'Private comments созданной конфигурации',
      expectedResult,
    );
    await page.waitForProcessingFinished(archive.name, ({ id }) => id === record.id);
    await page.openRestrictedTab();
    await page.openCreatedEditWizard();
    await page.checkAvailableToTag(availableTo, expectedResult);
    await page.checkValue(page.privateCommentsInput, privateComments, expectedResult);
  }
}
