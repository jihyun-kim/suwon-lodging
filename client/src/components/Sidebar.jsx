// client/src/components/Sidebar.jsx
import React from 'react';
import { CATEGORIES, CATEGORY_ORDER, fmt, summarize } from '../lodging';

export default function Sidebar({
  districts,
  lodgings,
  loading,
  vicariate,
  onChangeVicariate,
  selectedDistrict,
  onChangeDistrict,
  searchQuery,
  onChangeSearchQuery,
  categories,
  onToggleCategory,
  layers,
  onToggleLayer,
  onSelectDistrict,
  onSelectLodging,
  activeCode,
  addCategory,
  onStartAdd
}) {
  const visibleDistricts = districts.filter((d) => vicariate === 0 || d.vicariate === vicariate);
  const s = summarize(lodgings);

  return (
    <aside className="sidebar">
      <div className="filter-panel">
        <input
          type="text"
          className="search-input"
          placeholder="시설명, 지구명, 주소, 메모 검색..."
          value={searchQuery}
          onChange={(e) => onChangeSearchQuery(e.target.value)}
        />
        <div className="tab-row">
          {[
            { id: 0, label: '전체' },
            { id: 1, label: '제1대리구(서)' },
            { id: 2, label: '제2대리구(동)' }
          ].map((t) => (
            <button key={t.id} className={`tab-btn ${vicariate === t.id ? 'active' : ''}`} onClick={() => onChangeVicariate(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <select className="district-select" value={selectedDistrict} onChange={(e) => onChangeDistrict(e.target.value)}>
          <option value="ALL">전체 지구 ({visibleDistricts.length}개)</option>
          {visibleDistricts.map((d) => (
            <option key={d.code} value={d.name}>
              {d.name} (제{d.vicariate}대리구)
            </option>
          ))}
        </select>

        {/* 숙박 유형: 누르면 지도·목록에서 켜고 끈다. 숫자는 현재 필터 기준 합계 */}
        <div className="category-cards">
          {CATEGORY_ORDER.map((c) => {
            const info = CATEGORIES[c];
            const t = s[c];
            return (
              <button
                key={c}
                className={`category-card ${categories[c] ? 'on' : 'off'}`}
                style={{ '--cat': info.color }}
                onClick={() => onToggleCategory(c)}
                title={`${info.label} 표시 켜기/끄기`}
              >
                <span className="cc-head">
                  <span className={`legend-mark shape-${info.shape}`} style={{ background: info.color }} />
                  {info.label}
                </span>
                <strong className="cc-total">{fmt(t.total)}명</strong>
                <span className="cc-sub">
                  {c === 'parish'
                    ? `홈 ${fmt(t.homestay)} · 성당 ${fmt(t.churchstay)}`
                    : `${t.count}곳`}
                </span>
                {c === 'parish' && <span className="cc-sub">입력 {t.filled}/{t.count}곳</span>}
              </button>
            );
          })}
        </div>
        <div className="add-row">
          {['diocese', 'municipal'].map((c) => (
            <button
              key={c}
              className={`add-btn ${addCategory === c ? 'active' : ''}`}
              style={{ '--cat': CATEGORIES[c].color }}
              onClick={() => onStartAdd(c)}
            >
              + {CATEGORIES[c].label} 추가
            </button>
          ))}
        </div>
      </div>

      <div className="layer-bar">
        <label><input type="checkbox" checked={layers.boundary} onChange={() => onToggleLayer('boundary')} /> 경계선</label>
        <label><input type="checkbox" checked={layers.district} onChange={() => onToggleLayer('district')} /> 지구경계</label>
        <label title={layers.district ? '지구경계를 보는 동안에는 본당경계를 숨깁니다' : undefined}>
          <input type="checkbox" checked={layers.parishArea && !layers.district} disabled={layers.district} onChange={() => onToggleLayer('parishArea')} /> 본당경계
        </label>
        <label><input type="checkbox" checked={layers.lodgings} onChange={() => onToggleLayer('lodgings')} /> 숙박마커</label>
      </div>

      <div className="list-scroll">
        {loading ? (
          <div className="status-msg">불러오는 중...</div>
        ) : (
          <>
            <div className="list-heading">관할 지구 ({visibleDistricts.length})</div>
            {visibleDistricts.map((d) => (
              <div
                key={d.code}
                className={`district-item ${selectedDistrict === d.name ? 'active' : ''}`}
                onClick={() => onSelectDistrict(selectedDistrict === d.name ? null : d)}
              >
                <span className="district-name">
                  <span className="district-swatch" style={{ background: d.color }} />
                  {d.name}
                </span>
                <span className={`vic-pill v${d.vicariate}`}>제{d.vicariate}대리구</span>
              </div>
            ))}

            <div className="list-heading">숙박시설 ({lodgings.length}곳)</div>
            {lodgings.length === 0 && <div className="status-msg">조건에 맞는 시설이 없습니다</div>}
            {lodgings.map((l) => (
              <div
                key={l.code}
                className={`place-row ${activeCode === l.code ? 'active' : ''}`}
                onClick={() => onSelectLodging(l)}
              >
                <span className="type-badge" style={{ background: CATEGORIES[l.category].color }}>
                  {CATEGORIES[l.category].label}
                </span>
                <div className="place-main">
                  <div className="place-name">{l.name}</div>
                  <div className="place-sub">
                    {l.vicariate ? `제${l.vicariate}대리구 · ${l.districtName}` : '대리구 미지정'}
                  </div>
                </div>
                <div className={`place-count ${l.total == null ? 'empty' : ''}`}>
                  {l.total == null ? '미입력' : `${fmt(l.total)}명`}
                  {l.category === 'parish' && l.total != null && (
                    <span className="place-count-sub">홈 {fmt(l.homestay)} · 성당 {fmt(l.churchstay)}</span>
                  )}
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </aside>
  );
}
