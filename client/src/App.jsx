import React, { useEffect, useMemo, useState } from 'react';
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import MapView from './components/MapView';
import Legend from './components/Legend';
import LodgingEditor from './components/LodgingEditor';
import ErrorBoundary from './components/ErrorBoundary';
import { API_BASE } from './lodging';
import './styles/main.css';

// 처음 화면: 교구 경계 범위에 맞춘다 (home). center/zoom 은 경계 데이터가 오기 전 잠깐 쓰는 값
const INITIAL_VIEW = { center: [37.285, 127.22], zoom: 10, home: true };

export default function App() {
  const [boundaries, setBoundaries] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [parishAreas, setParishAreas] = useState([]);
  const [lodgings, setLodgings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [vicariate, setVicariate] = useState(0);
  const [selectedDistrict, setSelectedDistrict] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [categories, setCategories] = useState({ parish: true, diocese: true, municipal: true });
  const [layers, setLayers] = useState({ boundary: true, district: false, parishArea: true, lodgings: true });
  const [mapFocus, setMapFocus] = useState(INITIAL_VIEW);
  const [activeCode, setActiveCode] = useState(null);
  // 편집 중인 시설: 기존 시설이면 lodging 객체, 새 시설이면 { category, ts } (code 없음)
  const [editing, setEditing] = useState(null);
  // 편집 패널에서 주소로 찾은 위치 (저장 전): 지도에 '+' 표시로 보여 준다
  const [draftPos, setDraftPos] = useState(null);

  useEffect(() => {
    const get = (path, key, set) =>
      fetch(`${API_BASE}${path}`)
        .then((r) => r.json())
        .then((d) => set(d[key] || []))
        .catch((err) => console.error(err));
    get('/api/districts', 'districts', setDistricts);
    get('/api/boundaries', 'boundaries', setBoundaries);
    get('/api/places/areas', 'areas', setParishAreas);
    get('/api/lodgings', 'lodgings', setLodgings).finally(() => setLoading(false));
  }, []);

  // 시설은 230개 정도라 한 번에 받아서 화면에서 거른다
  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return lodgings.filter(
      (l) =>
        categories[l.category] &&
        (vicariate === 0 || l.vicariate === vicariate) &&
        (selectedDistrict === 'ALL' || l.districtName === selectedDistrict) &&
        (!q || [l.name, l.districtName, l.address, l.memo].some((s) => (s || '').toLowerCase().includes(q)))
    );
  }, [lodgings, categories, vicariate, selectedDistrict, searchQuery]);

  const handleSelectDistrict = (d) => {
    if (!d) {
      setSelectedDistrict('ALL');
      return;
    }
    setSelectedDistrict(d.name);
    setMapFocus({ center: d.center, zoom: 12, districtCode: d.code, ts: Date.now() });
  };

  const handleSelectLodging = (l) => {
    setActiveCode(l.code);
    setEditing(l);
    setDraftPos(null);
    setMapFocus({ center: [l.lat, l.lng], zoom: 15, placeCode: l.placeCode, lodgingCode: l.code, ts: Date.now() });
  };

  // 새 교구시설·지자체 공동시설: 빈 입력 패널을 열고, 위치는 패널에서 주소로 찾는다
  const handleStartAdd = (category) => {
    setActiveCode(null);
    setDraftPos(null);
    setEditing({ category, ts: Date.now(), name: '', address: '', phone: '', memo: '', capacity: null });
  };

  const handleLocate = (pos) => {
    setDraftPos(pos);
    setMapFocus({ center: [pos.lat, pos.lng], zoom: 16, ts: Date.now() });
  };

  const closeEditor = () => {
    setEditing(null);
    setDraftPos(null);
  };

  const handleSaved = (saved) => {
    setLodgings((prev) => {
      const i = prev.findIndex((l) => l.code === saved.code);
      return i === -1 ? [...prev, saved] : prev.map((l) => (l.code === saved.code ? saved : l));
    });
    setCategories((prev) => ({ ...prev, [saved.category]: true }));
    setActiveCode(saved.code);
    setEditing(saved);
    setDraftPos(null);
  };

  const handleDeleted = (code) => {
    setLodgings((prev) => prev.filter((l) => l.code !== code));
    closeEditor();
    setActiveCode(null);
  };

  const handleReset = () => {
    setVicariate(0);
    setSelectedDistrict('ALL');
    setSearchQuery('');
    setCategories({ parish: true, diocese: true, municipal: true });
    setActiveCode(null);
    closeEditor();
    setMapFocus({ ...INITIAL_VIEW, ts: Date.now() });
  };

  return (
    <div className="app-shell">
      <Header lodgings={lodgings} onReset={handleReset} />
      <div className="main-container">
        <Sidebar
          districts={districts}
          lodgings={filtered}
          loading={loading}
          vicariate={vicariate}
          onChangeVicariate={(v) => {
            setVicariate(v);
            setSelectedDistrict('ALL');
          }}
          selectedDistrict={selectedDistrict}
          onChangeDistrict={(name) => handleSelectDistrict(districts.find((d) => d.name === name))}
          searchQuery={searchQuery}
          onChangeSearchQuery={setSearchQuery}
          categories={categories}
          onToggleCategory={(c) => setCategories((prev) => ({ ...prev, [c]: !prev[c] }))}
          layers={layers}
          onToggleLayer={(k) => setLayers((prev) => ({ ...prev, [k]: !prev[k] }))}
          onSelectDistrict={handleSelectDistrict}
          onSelectLodging={handleSelectLodging}
          activeCode={activeCode}
          addCategory={editing && !editing.code ? editing.category : null}
          onStartAdd={handleStartAdd}
        />
        <ErrorBoundary>
          <MapView
            boundaries={boundaries}
            districts={districts}
            parishAreas={parishAreas}
            lodgings={filtered}
            layers={layers}
            selectedDistrict={selectedDistrict}
            mapFocus={mapFocus}
            activeCode={activeCode}
            draft={editing && draftPos ? { ...draftPos, category: editing.category } : null}
            onSelectLodging={handleSelectLodging}
          />
        </ErrorBoundary>
        {editing && (
          <LodgingEditor
            key={editing.code || `new-${editing.category}-${editing.ts}`}
            lodging={editing}
            onSaved={handleSaved}
            onDeleted={handleDeleted}
            onClose={closeEditor}
            onLocate={handleLocate}
          />
        )}
        <button
          className={`district-toggle ${layers.district ? 'active' : ''}`}
          onClick={() => setLayers((prev) => ({ ...prev, district: !prev.district }))}
          title="지구 경계선과 지구 이름을 지도에 표시합니다"
        >
          {layers.district ? '지구 경계 숨기기' : '지구 경계 보기'}
        </button>
        <Legend />
      </div>
    </div>
  );
}
