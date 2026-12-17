// client/src/components/Header.jsx
import React from 'react';
import { CATEGORIES, CATEGORY_ORDER, fmt, summarize } from '../lodging';

export default function Header({ lodgings, onReset }) {
  const s = summarize(lodgings);
  const grand = CATEGORY_ORDER.reduce((sum, c) => sum + s[c].total, 0);
  return (
    <header className="top-header">
      <div className="header-left">
        <div className="cross-badge">✝</div>
        <div>
          <h1>천주교 수원교구 숙박시설 지도</h1>
          <span className="subtitle">성당 · 교구시설 · 지자체 공동시설 수용 인원</span>
        </div>
      </div>
      <div className="header-stats">
        {CATEGORY_ORDER.map((c) => (
          <div key={c} className="stat">
            <span className={`stat-mark shape-${CATEGORIES[c].shape}`} style={{ background: CATEGORIES[c].color }} />
            <span className="stat-label">{CATEGORIES[c].label}</span>
            <strong>{fmt(s[c].total)}명</strong>
          </div>
        ))}
        <div className="stat grand">
          <span className="stat-label">합계</span>
          <strong>{fmt(grand)}명</strong>
        </div>
        <button className="btn-reset" onClick={onReset}>전체 보기</button>
      </div>
    </header>
  );
}
