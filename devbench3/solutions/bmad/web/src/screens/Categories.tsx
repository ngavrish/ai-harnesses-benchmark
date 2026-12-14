import { useMemo, useState, type ReactNode } from 'react';
import { list } from '../core/model';
import { newId } from '../core/storage';
import type { Category } from '../core/types';
import { useHH } from '../context';
import { FormError, RowBtn } from '../ui';
import { sortByOrder } from './Accounts';

export function Categories(): ReactNode {
  const { store, snap } = useHH();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'income' | 'expense'>('expense');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const categories = useMemo(
    () => sortByOrder(list<Category>(snap.view, 'category'), snap.state.order),
    [snap.view, snap.state.order],
  );
  const canWrite = store.canWrite;

  const add = () => {
    const n = name.trim();
    if (!n || n.length > 50) return setError('VALIDATION: category name must be 1–50 characters');
    if (categories.some((c) => c.kind === kind && c.name.trim().toLowerCase() === n.toLowerCase()))
      return setError('DUPLICATE_NAME: category already exists');
    if (!store.create('category', { name: n, kind }, newId())) return setError('FORBIDDEN: read-only access');
    setError(null);
    setName('');
  };

  const saveEdit = (c: Category) => {
    const n = editName.trim();
    if (!n || n.length > 50) return setError('VALIDATION: category name must be 1–50 characters');
    store.update('category', c.id, { name: n });
    setEditing(null);
    setError(null);
  };

  const del = (c: Category) => {
    const used = Object.values(snap.view.transaction ?? {}).some((t) =>
      ((t.splits as { categoryId: string }[] | undefined) ?? []).some((s) => s.categoryId === c.id),
    );
    if (used) return setError('IN_USE: category has transactions');
    store.remove('category', c.id);
    setError(null);
  };

  return (
    <section>
      <h3>Categories</h3>
      {canWrite && (
        <div className="form">
          <input data-testid="category-name" placeholder="name" value={name} onChange={(e) => setName(e.target.value)} />
          <select
            data-testid="category-kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as 'income' | 'expense')}
          >
            <option value="income">income</option>
            <option value="expense">expense</option>
          </select>
          <button data-testid="category-add" onClick={add}>
            Add
          </button>
        </div>
      )}
      <FormError error={error} />
      {categories.map((c) => (
        <div key={c.id} className="row" data-testid="category-row">
          {editing === c.id ? (
            <>
              <input data-testid="category-edit-name" value={editName} onChange={(e) => setEditName(e.target.value)} />
              <RowBtn testid="category-edit-save" label="Save" onClick={() => saveEdit(c)} />
            </>
          ) : (
            <span className="name">{c.name}</span>
          )}
          <span className="meta" data-meta={` (${c.kind})`} />
          {canWrite && editing !== c.id && (
            <RowBtn
              testid="category-edit"
              label="Edit"
              onClick={() => {
                setEditing(c.id);
                setEditName(c.name);
              }}
            />
          )}
          {canWrite && <RowBtn testid="category-delete" label="Delete" onClick={() => del(c)} />}
        </div>
      ))}
    </section>
  );
}
