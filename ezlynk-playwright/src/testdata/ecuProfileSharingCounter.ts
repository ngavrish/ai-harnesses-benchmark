import { createRunName } from './runData.js';

/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-900355-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
const SHARED_PROFILE_NAME = 'AAT-REAL ECMTCM 1';

/**
 * Данные кейса AA-900355-001: счётчик вкладки "TECH-TO-TECH SHARING (X)" у чужого профиля,
 * собственного нерасшаренного draft-профиля и собственного профиля, расшаренного технику B.
 */
export const ECU_PROFILE_SHARING_COUNTER = {
  caseId: CASE_ID,
  title: 'Счётчик "TECH-TO-TECH SHARING (X)" равен числу получателей собственного профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Чужой профиль техника B на вкладке PUBLIC (только чтение). */
  foreignProfileName: 'AAT-REAL B rated',
  /** Собственный нерасшаренный draft-профиль техника A (только чтение). */
  draftProfileName: 'AAT-REAL AA-900676 copy',
  /**
   * Источник копии: собственный public-профиль кейса. На стенде он расшарен не одному технику B,
   * а ещё и остаткам чужих прогонов, поэтому кейс идёт на его копии с меткой прогона.
   */
  sharedSourceName: SHARED_PROFILE_NAME,
  /** Имя копии с меткой прогона: публикуется и расшаривается только технику B. */
  sharedProfileName: createRunName(`${SHARED_PROFILE_NAME} AA-900355`),
  /** Компания техника B — единственный получатель копии. */
  recipientCompany: 'AAT-ECU Tech B',
  /**
   * Email техника B — получателя шары копии.
   * @returns Адрес техника B из окружения.
   */
  readRecipientEmail(): string {
    return readRequiredEnv('TECH_B_EMAIL');
  },
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    /** Корни папки переполнены строками других прогонов: читается одна большая порция. */
    profile: '/api/ECUProfile/',
  },
  /** Подпись вкладки; в DOM она строчная, заглавной её делает CSS, поэтому читается innerText. */
  sharingTabLabel: 'TECH-TO-TECH SHARING',
  counters: { foreign: 0, unshared: 0, shared: 1 },
  /** Ответы стенда на копирование, публикацию, шару и удаление бывают дольше минуты. */
  slowResponseTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    foreign: '1.1 Название вкладки содержит "TECH-TO-TECH SHARING (0)".',
    unshared: '2.1 Название вкладки содержит "TECH-TO-TECH SHARING (0)".',
    shared:
      '3.1 X в "TECH-TO-TECH SHARING (X)" равно числу техников, которым текущий техник расшарил профиль: "TECH-TO-TECH SHARING (1)" (техник B "AAT-ECU Tech B").',
  },
};
