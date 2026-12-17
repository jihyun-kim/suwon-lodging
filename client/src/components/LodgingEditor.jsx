// client/src/components/LodgingEditor.jsx
// 숙박시설 인원 입력 패널 (지도 왼쪽 위에 뜬다)
//   성당: 홈스테이 인원, 성당스테이 인원, 메모
//   교구시설·지자체 공동시설: 이름, 주소, 전화, 인원, 메모 (새 시설이면 저장할 때 추가)
import React, { useState } from 'react';
import { API_BASE, CATEGORIES, fmt } from '../lodging';

const toInput = (n) => (n == null ? '' : String(n));
const sumOf = (...vals) => (vals.every((v) => v === '') ? null : vals.reduce((s, v) => s + (Number(v) || 0), 0));

export default function LodgingEditor({ lodging, onSaved, onDeleted, onClose }) {
  const isNew = !lodging.code;
  const isParish = lodging.category === 'parish';
  const info = CATEGORIES[lodging.category];
  const [form, setForm] = useState({
    name: lodging.name || '',
    address: lodging.address || '',
    phone: lodging.phone || '',
    memo: lodging.memo || '',
    homestay: toInput(lodging.homestay),
    churchstay: toInput(lodging.churchstay),
    capacity: toInput(lodging.capacity)
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedAt, setSavedAt] = useState(null);

  const set = (k) => (e) => {
    const v = e.target.value;
    // 인원 칸에는 숫자만
    if (['homestay', 'churchstay', 'capacity'].includes(k) && !/^\d*$/.test(v)) return;
    setForm((prev) => ({ ...prev, [k]: v }));
    setSavedAt(null);
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    const body = isParish
      ? { homestay: form.homestay, churchstay: form.churchstay, memo: form.memo }
      : { name: form.name, address: form.address, phone: form.phone, capacity: form.capacity, memo: form.memo };
    if (isNew) Object.assign(body, { category: lodging.category, lat: lodging.lat, lng: lodging.lng });
    try {
      const res = await fetch(`${API_BASE}/api/lodgings${isNew ? '' : `/${lodging.code}`}`, {
        method: isNew ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || '저장 실패');
      onSaved(data);
      setSavedAt(new Date());
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`'${lodging.name}' 시설을 삭제할까요?`)) return;
    try {
      const res = await fetch(`${API_BASE}/api/lodgings/${lodging.code}`, { method: 'DELETE' });
      if (!res.ok) throw new Error((await res.json()).error || '삭제 실패');
      onDeleted(lodging.code);
    } catch (err) {
      setError(err.message);
    }
  };

  const total = isParish ? sumOf(form.homestay, form.churchstay) : form.capacity === '' ? null : Number(form.capacity);

  return (
    <form className="editor-panel" style={{ '--cat': info.color }} onSubmit={save}>
      <div className="editor-head">
        <span className="type-badge" style={{ background: info.color }}>{info.label}</span>
        <strong className="editor-title">{isNew ? `새 ${info.label}` : lodging.name}</strong>
        <button type="button" className="editor-close" onClick={onClose} title="닫기">×</button>
      </div>
      {!isNew && (
        <div className="editor-sub">
          {lodging.vicariate ? `제${lodging.vicariate}대리구 · ${lodging.districtName}` : '대리구 미지정'}
          {lodging.address && <> · {lodging.address}</>}
        </div>
      )}
      {isNew && <div className="editor-sub">위치: {lodging.lat.toFixed(5)}, {lodging.lng.toFixed(5)} (대리구·지구는 저장할 때 자동 지정)</div>}

      {!isParish && (
        <>
          <label className="field">
            <span>시설 이름</span>
            <input value={form.name} onChange={set('name')} placeholder="예) 교구 청소년수련원" required autoFocus={isNew} />
          </label>
          <label className="field">
            <span>주소</span>
            <input value={form.address} onChange={set('address')} />
          </label>
          <label className="field">
            <span>전화</span>
            <input value={form.phone} onChange={set('phone')} />
          </label>
        </>
      )}

      <div className="count-row">
        {isParish ? (
          <>
            <label className="field count">
              <span>홈스테이</span>
              <input inputMode="numeric" value={form.homestay} onChange={set('homestay')} placeholder="0" autoFocus />
            </label>
            <label className="field count">
              <span>성당스테이</span>
              <input inputMode="numeric" value={form.churchstay} onChange={set('churchstay')} placeholder="0" />
            </label>
          </>
        ) : (
          <label className="field count">
            <span>수용 인원</span>
            <input inputMode="numeric" value={form.capacity} onChange={set('capacity')} placeholder="0" />
          </label>
        )}
        <div className="count-total">
          <span>합계</span>
          <strong>{fmt(total)}명</strong>
        </div>
      </div>

      <label className="field">
        <span>메모</span>
        <textarea rows={2} value={form.memo} onChange={set('memo')} placeholder="담당자, 조건 등" />
      </label>

      {error && <div className="editor-error">{error}</div>}
      <div className="editor-actions">
        {!isNew && !isParish && (
          <button type="button" className="btn-delete" onClick={remove}>삭제</button>
        )}
        <span className="editor-status">{savedAt && `저장됨 ${savedAt.toLocaleTimeString('ko-KR')}`}</span>
        <button type="submit" className="btn-save" disabled={saving}>{saving ? '저장 중...' : isNew ? '추가' : '저장'}</button>
      </div>
      <div className="editor-hint">빈 칸은 '미입력', 0은 '수용 불가'로 구분됩니다</div>
    </form>
  );
}
