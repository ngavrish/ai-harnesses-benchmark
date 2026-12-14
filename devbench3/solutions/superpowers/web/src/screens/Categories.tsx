import { FormEvent, useState } from 'react';
import { ApiError, uuid } from '../api';
import { FormError, useAction, useStoreVersion, ValidationError } from '../ui';
import type { ScreenProps } from './Shell';

export function CategoriesScreen({ store }: ScreenProps) {
  useStoreVersion(store);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('expense');
  const { run, error } = useAction(store);
  const cats = store.list('category');
  const txs = store.list('transaction');

  const add = (e: FormEvent) => {
    e.preventDefault();
    void run(() => {
      const n = name.trim();
      if (!n || n.length > 50) throw new ValidationError('name must be 1–50 characters');
      if (cats.some((c) => c.kind === kind && String(c.name).trim().toLowerCase() === n.toLowerCase()))
        throw new ApiError(409, 'DUPLICATE_NAME', 'category already exists');
      store.mutate('category', 'create', uuid(), { name: n, kind });
      setName('');
    });
  };

  const remove = (id: string) =>
    void run(() => {
      if (txs.some((t) => (t.splits ?? []).some((s: { categoryId: string }) => s.categoryId === id)))
        throw new ApiError(409, 'IN_USE', 'category is used by transactions');
      store.mutate('category', 'delete', id);
    });

  return (
    <section>
      <h3>Categories</h3>
      {store.canWrite && (
        <form onSubmit={add}>
          <input data-testid="category-name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <select data-testid="category-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="income">income</option>
            <option value="expense">expense</option>
          </select>
          <button data-testid="category-add" type="submit">
            Add
          </button>
        </form>
      )}
      <FormError error={error} />
      <ul className="list">
        {cats.map((c) => (
          <li key={c.id}>
            <span data-testid="category-row">{c.name}</span> <small>({c.kind})</small>
            {store.canWrite && (
              <button data-testid="category-delete" onClick={() => remove(c.id)}>
                Delete
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
