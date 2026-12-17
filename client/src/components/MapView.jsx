// client/src/components/MapView.jsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CATEGORIES, fmt } from '../lodging';

// 레이어 쌓는 순서 (아래 → 위): 지구 채우기 → 본당 경계 → 지구 경계선 → 교구/대리구 경계선
//   → 선택한 지구 강조 → 깜빡임 강조 → 지구 이름 라벨 → 숙박 마커(600)
const PANES = { district: 410, parishArea: 420, districtLine: 425, boundary: 440, districtSelected: 445, highlight: 450, districtLabel: 460 };

// 본당 클릭 시 경계 깜빡임 시간 (styles/main.css 의 .parish-blink 애니메이션 길이와 맞춤)
const BLINK_MS = 2400;

const STYLE = {
  diocese: { color: '#111827', weight: 5, opacity: 0.9 },
  splitCasing: { color: '#ffffff', weight: 12, opacity: 0.9 }, // 굵은 선이 어떤 배경에서도 보이도록 흰 테두리
  split: { color: '#1d4ed8', weight: 7, opacity: 1 },
  parishArea: { color: '#475569', weight: 1, opacity: 0.75, fillColor: '#ffffff', fillOpacity: 0 },
  parishAreaHover: { color: '#0f172a', weight: 3, opacity: 1, fillOpacity: 0.15 },
  blink: { color: '#ef4444', weight: 5, opacity: 1, fillColor: '#ef4444', fillOpacity: 0.25 },
  districtFill: { stroke: false, fillOpacity: 0.12 },
  districtLine: { color: '#c2410c', weight: 2.5, opacity: 0.95, dashArray: '8 5', fill: false },
  districtSelectedCasing: { color: '#ffffff', weight: 9, opacity: 0.9, fill: false },
  districtSelected: { color: '#ea580c', weight: 5, opacity: 1, fillColor: '#fb923c', fillOpacity: 0.18 }
};

const districtLabelIcon = (name, selected) =>
  L.divIcon({ className: '', html: `<span class="district-label${selected ? ' selected' : ''}">${name}</span>`, iconSize: null });

export default function MapView({
  boundaries,
  districts,
  parishAreas,
  lodgings,
  layers,
  selectedDistrict,
  mapFocus,
  activeCode,
  addCategory,
  draft,
  onMapClick,
  onSelectLodging
}) {
  const mapElRef = useRef(null);
  const mapRef = useRef(null);
  const boundaryRef = useRef(L.layerGroup());
  const districtRef = useRef(L.layerGroup()); // 지구 경계선 + 이름 (지구 경계 버튼)
  const districtSelectedRef = useRef(L.layerGroup()); // 선택한 지구 강조 (버튼과 상관없이 항상 표시)
  const parishAreaRef = useRef(L.layerGroup());
  const lodgingRef = useRef(L.layerGroup());
  const draftRef = useRef(L.layerGroup()); // 저장 전 새 시설 위치
  const markersRef = useRef({});
  const parishRendererRef = useRef(L.canvas({ pane: 'parishArea' })); // 본당 경계용 canvas (한 번만 생성)
  const areaByCodeRef = useRef(new Map()); // 본당 code → 관할구역 좌표
  const blinkRef = useRef({ layer: null, timer: null });
  const [zoom, setZoom] = useState(10);
  // 지도 이벤트에서 최신 콜백을 부르기 위한 ref (지도는 한 번만 만든다)
  const onMapClickRef = useRef(onMapClick);
  const onSelectRef = useRef(onSelectLodging);
  onMapClickRef.current = onMapClick;
  onSelectRef.current = onSelectLodging;

  // 본당 경계를 잠깐 깜빡인다. 본당경계 레이어가 꺼져 있어도 보이도록 별도 폴리곤을 그렸다가 지운다
  const blinkParish = useCallback((code) => {
    const map = mapRef.current;
    const area = areaByCodeRef.current.get(code);
    if (!map || !area) return;

    const prev = blinkRef.current;
    if (prev.layer) map.removeLayer(prev.layer);
    clearTimeout(prev.timer);

    const layer = L.polygon(area, { ...STYLE.blink, pane: 'highlight', interactive: false, className: 'parish-blink' }).addTo(map);
    blinkRef.current = {
      layer,
      timer: setTimeout(() => {
        map.removeLayer(layer);
        blinkRef.current = { layer: null, timer: null };
      }, BLINK_MS)
    };
  }, []);

  useEffect(() => {
    const map = L.map(mapElRef.current).setView([37.285, 127.22], 10);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    Object.entries(PANES).forEach(([name, z]) => {
      map.createPane(name).style.zIndex = String(z);
    });

    boundaryRef.current.addTo(map);
    districtRef.current.addTo(map);
    districtSelectedRef.current.addTo(map);
    parishAreaRef.current.addTo(map);
    lodgingRef.current.addTo(map);
    draftRef.current.addTo(map);

    map.on('zoomend', () => setZoom(map.getZoom()));
    map.on('click', (e) => onMapClickRef.current(e.latlng.lat, e.latlng.lng));
    mapRef.current = map;
    return () => {
      clearTimeout(blinkRef.current.timer);
      map.remove();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const toggle = (on, ref) => (on ? map.addLayer(ref.current) : map.removeLayer(ref.current));
    toggle(layers.boundary, boundaryRef);
    toggle(layers.district, districtRef);
    toggle(layers.parishArea, parishAreaRef);
    toggle(layers.lodgings, lodgingRef);
  }, [layers]);

  // 교구 외곽선 / 대리구 구분선 (서버 /api/boundaries)
  useEffect(() => {
    const group = boundaryRef.current;
    group.clearLayers();

    boundaries
      .filter((b) => b.kind === 'diocese')
      .forEach((b) => {
        L.polygon(b.coords, { ...STYLE.diocese, pane: 'boundary', fill: false, interactive: false }).addTo(group);
      });

    boundaries
      .filter((b) => b.kind === 'split')
      .forEach((b) => {
        L.polyline(b.coords, { ...STYLE.splitCasing, pane: 'boundary', interactive: false }).addTo(group);
        L.polyline(b.coords, { ...STYLE.split, pane: 'boundary' })
          .bindTooltip(b.name, { sticky: true })
          .addTo(group);
      });
  }, [boundaries]);

  // 지구 경계선: 지구별 연한 채우기 + 주황 점선 + 지구 이름 (지구 경계 버튼으로 켜고 끈다)
  useEffect(() => {
    const group = districtRef.current;
    group.clearLayers();
    districts.forEach((d) => {
      if (!Array.isArray(d.coords) || d.coords.length === 0) return;
      L.polygon(d.coords, { ...STYLE.districtFill, pane: 'district', fillColor: d.color || '#2563eb' })
        .bindPopup(`<strong>${d.name}</strong> (제${d.vicariate}대리구)`)
        .addTo(group);
      L.polygon(d.coords, { ...STYLE.districtLine, pane: 'districtLine', interactive: false }).addTo(group);
      if (d.name !== selectedDistrict) {
        L.marker(d.center, { icon: districtLabelIcon(d.name, false), pane: 'districtLabel', interactive: false }).addTo(group);
      }
    });
  }, [districts, selectedDistrict]);

  // 선택한 지구: 굵은 주황 경계 + 이름. 지구 경계 버튼이 꺼져 있어도 보인다
  useEffect(() => {
    const group = districtSelectedRef.current;
    group.clearLayers();
    const d = districts.find((x) => x.name === selectedDistrict);
    if (!d || !Array.isArray(d.coords) || d.coords.length === 0) return;
    L.polygon(d.coords, { ...STYLE.districtSelectedCasing, pane: 'districtSelected', interactive: false }).addTo(group);
    L.polygon(d.coords, { ...STYLE.districtSelected, pane: 'districtSelected', interactive: false }).addTo(group);
    L.marker(d.center, { icon: districtLabelIcon(d.name, true), pane: 'districtLabel', interactive: false }).addTo(group);
  }, [districts, selectedDistrict]);

  // 본당 관할구역 경계 (서버 /api/places/areas, 사이트의 range 데이터). 222개라 canvas 로 그린다
  useEffect(() => {
    const group = parishAreaRef.current;
    group.clearLayers();
    const renderer = parishRendererRef.current;
    areaByCodeRef.current = new Map(parishAreas.map((a) => [a.code, a.area]));

    parishAreas.forEach((a) => {
      if (!Array.isArray(a.area) || a.area.length < 3) return;
      const label = `${a.name} · 제${a.vicariate}대리구 ${a.districtName}`;
      const poly = L.polygon(a.area, { ...STYLE.parishArea, pane: 'parishArea', renderer })
        .bindTooltip(label, { sticky: true })
        .addTo(group);
      poly.on('mouseover', () => poly.setStyle(STYLE.parishAreaHover));
      poly.on('mouseout', () => poly.setStyle(STYLE.parishArea));
      poly.on('click', () => blinkParish(a.code));
    });
  }, [parishAreas, blinkParish]);

  // 숙박시설 마커: 유형별 모양(성당 ●, 교구시설 ■, 지자체 ◆)과 색, 안에 수용 인원 숫자
  useEffect(() => {
    const group = lodgingRef.current;
    group.clearLayers();
    markersRef.current = {};

    const size = zoom >= 13 ? 26 : zoom >= 11 ? 20 : 15;
    const fontSize = zoom >= 13 ? 11 : zoom >= 11 ? 10 : 8;

    lodgings.forEach((l) => {
      const info = CATEGORIES[l.category];
      const empty = l.total == null;
      const active = l.code === activeCode;
      const label = empty ? '' : l.total >= 10000 ? `${Math.round(l.total / 1000)}k` : String(l.total);
      const icon = L.divIcon({
        className: '',
        html:
          `<div class="lodging-marker shape-${info.shape}${empty ? ' empty' : ''}${active ? ' active' : ''}"` +
          ` style="--cat:${info.color};min-width:${size}px;height:${size}px;font-size:${fontSize}px;">` +
          `<span>${label}</span></div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2]
      });

      const detail =
        l.category === 'parish'
          ? `홈스테이 ${fmt(l.homestay)} · 성당스테이 ${fmt(l.churchstay)}`
          : `수용 인원 ${fmt(l.capacity)}`;
      const marker = L.marker([l.lat, l.lng], { icon, zIndexOffset: active ? 1000 : l.category === 'parish' ? 0 : 500 })
        .bindTooltip(
          `<strong>${l.name}</strong> <span style="color:${info.color}">[${info.label}]</span><br/>` +
            `${empty ? '인원 미입력' : `<b>${fmt(l.total)}명</b> (${detail})`}`,
          { direction: 'top', offset: [0, -size / 2] }
        )
        .addTo(group);
      marker.on('click', () => {
        onSelectRef.current(l);
        if (l.placeCode) blinkParish(l.placeCode);
      });
      markersRef.current[l.code] = marker;
    });
  }, [lodgings, zoom, activeCode, blinkParish]);

  // 새 시설 위치 (저장 전): 깜빡이는 표시
  useEffect(() => {
    const group = draftRef.current;
    group.clearLayers();
    if (!draft) return;
    const info = CATEGORIES[draft.category];
    L.marker([draft.lat, draft.lng], {
      icon: L.divIcon({
        className: '',
        html: `<div class="lodging-marker shape-${info.shape} draft" style="--cat:${info.color};min-width:26px;height:26px;"><span>+</span></div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      }),
      zIndexOffset: 2000,
      interactive: false
    }).addTo(group);
  }, [draft]);

  // 시설 추가 대기 중에는 지도 커서를 십자로
  useEffect(() => {
    mapElRef.current?.classList.toggle('picking', Boolean(addCategory));
  }, [addCategory]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapFocus?.center) return;

    // 사이드바에서 본당을 고른 경우 (mapFocus.placeCode): 관할구역 전체가 보이게 맞춘 뒤,
    // 이동이 끝나면 경계를 깜빡인다 (고정 확대로는 경계가 화면 밖에 있어 깜빡임이 보이지 않음)
    const area = mapFocus.placeCode && areaByCodeRef.current.get(mapFocus.placeCode);

    // 지구를 고른 경우: 지구 경계 전체가 보이게 맞춘다
    const district = mapFocus.districtCode && districts.find((d) => d.code === mapFocus.districtCode);
    if (district?.coords?.length) {
      map.fitBounds(L.latLngBounds(district.coords.flat(2)), { padding: [30, 30], maxZoom: 13 });
      return;
    }
    const onArrive = () => {
      if (mapFocus.lodgingCode) markersRef.current[mapFocus.lodgingCode]?.openTooltip();
      if (area) blinkParish(mapFocus.placeCode);
    };

    if (area) {
      map.once('moveend', onArrive);
      map.fitBounds(L.latLngBounds(area), { padding: [40, 40], maxZoom: 15 });
      return () => map.off('moveend', onArrive);
    }
    map.setView(mapFocus.center, mapFocus.zoom || 11);
    onArrive();
  }, [mapFocus, blinkParish]); // districts 는 일부러 제외: 데이터가 늦게 와도 지도를 다시 옮기지 않는다

  return <div ref={mapElRef} className="map-canvas" />;
}
