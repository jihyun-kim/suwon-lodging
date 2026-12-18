// client/src/components/Legend.jsx
import React from 'react';
import { CATEGORIES, CATEGORY_ORDER } from '../lodging';

export default function Legend() {
  return (
    <div className="legend-box">
      <div className="legend-title">[범례] 숫자 = 수용 인원</div>
      {CATEGORY_ORDER.map((c) => (
        <div key={c} className="legend-row">
          <span className={`legend-mark shape-${CATEGORIES[c].shape}`} style={{ background: CATEGORIES[c].color }} />
          {CATEGORIES[c].label} <span className="legend-desc">({CATEGORIES[c].desc})</span>
        </div>
      ))}
      <div className="legend-row">
        <span className="legend-mark shape-circle empty" /> 인원 미입력
      </div>
      <div className="legend-row"><span className="line" style={{ background: '#111827', height: '4px' }} /> 교구경계</div>
      <div className="legend-row"><span className="line" style={{ background: '#1d4ed8', height: '6px' }} /> 대리구 구분선</div>
      <div className="legend-row"><span className="line" style={{ background: '#e11d48', height: '4px', boxShadow: '0 0 0 1.5px #fff, 0 0 0 2.5px #cbd5e1' }} /> 지구경계</div>
      <div className="legend-row"><span className="line" style={{ background: '#475569', height: '1px' }} /> 본당경계</div>
    </div>
  );
}
