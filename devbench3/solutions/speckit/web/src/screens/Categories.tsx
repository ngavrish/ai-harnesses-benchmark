import { useState } from 'react';
import { sortByOrder } from '../calc';
import { useController, useHousehold } from '../context';
import { useCanEdit } from '../ui';

export function CategoriesScreen() {
  const c = useController();
  const { data, local } = useHousehold();
  const canEdit = useCanEdit();
  const [name, setName] = useState('');
  const [kind, setKind] = useState('expense');
  const cats = sortByOrder(Object.values(local.category), data?.order ?? {});
  const add = () => {
    if (c.act(() => c.addCategory(name, kind))) setName('');
  };
  return (
    <div>
      <h2>Categories</h2>
      {canEdit && (
        <div className="form">
          <input data-testid="category-name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <select data-testid="category-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="expense">expense</option>
            <option value="income">income</option>
          </select>
          <button data-testid="category-add" onClick={add}>
            Add category
          </button>
        </div>
      )}
      <ul className="list">
        {cats.map((cat) => (
          <li key={cat.id} data-testid="category-row">
            <span className="name">{cat.name}</span> <span className="kind">({cat.kind})</span>{' '}
            {canEdit && (
              <button data-testid="category-delete" onClick={() => c.act(() => c.deleteCategory(cat.id))}>
                Delete
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
