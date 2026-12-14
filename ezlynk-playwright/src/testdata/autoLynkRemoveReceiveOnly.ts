const CASE_ID = 'AA-900913-001';

/** Данные кейса AA-900913-001: удаление записи "Receive Only" из QUEUE с возвратом 2 токенов. */
export const AUTO_LYNK_REMOVE_RECEIVE_ONLY = {
  caseId: CASE_ID,
  title: 'Удаление записи с планом "Receive Only" требует подтверждения и возвращает 2 токена',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  vin: '1FT7W2BT0BEA99005',
  /** Тип машины, для которого план "Receive Only" стоит 2 токена (Diesel/Gasoline — 0). */
  vehicleType: 'Other vehicles',
  plan: 'Receive Only',
  /** Иконка плана "Receive Only" в строке QUEUE. */
  planIconTitle: 'Permanent lynk for Receive Only',
  removeOption: /^\s*Remove from the queue\s*$/,
  removeModalTitle: /^\s*Confirm removal\s*$/i,
  /** Предупреждение окна "CONFIRM REMOVAL". */
  removeWarning: /will not be auto-lynked with you\.\s*Are you sure\?/,
  /** Число токенов, возвращаемых за удалённую запись "Receive Only". */
  refundTokens: 2,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdownShown: '1.1 Открывается дропдаун с опцией "Remove from the queue".',
    modalShown: '2.1 Открывается модальное окно "CONFIRM REMOVAL" с предупреждением.',
    recordRemoved: '3.1 Запись удалена.',
    tokensReturned: '3.2 На баланс возвращено 2 токена.',
  },
};
