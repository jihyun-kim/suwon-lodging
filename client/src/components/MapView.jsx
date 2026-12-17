// client/src/components/MapView.jsx
// 카카오맵 SDK 로 그리는 지도: 교구·대리구 경계, 지구 경계, 본당 관할구역, 숙박시설 마커
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CATEGORIES, fmt } from '../lodging';
import { loadKakaoMaps } from '../kakaoLoader';

// 겹치는 순서 (zIndex, 클수록 위): 지구 채우기 → 본당 경계 → 지구 경계선 → 교구/대리구 경계선
//   → 선택한 지구 강조 → 깜빡임 강조 → 지구 이름 라벨 → 숙박 마커 → 저장 전 위치 → 툴팁
const Z = {
  district: 1, parishArea: 2, districtLine: 3, boundary: 4, districtSelected: 5, highlight: 6,
  districtLabel: 7, lodging: 10, lodgingDiocese: 11, lodgingActive: 12, draft: 13, tooltip: 20
};

// 본당 클릭 시 경계 깜빡임: 0.4초 간격으로 6번 (2.4초)
const BLINK_MS = 2400;
const BLINK_STEP = 400;

// 화면 코드는 Leaflet 식 확대 단계(zoom, 클수록 가까움)로 이야기하고, 카카오 level(1~14, 작을수록 가까움)로 바꿔 쓴다
const toLevel = (zoom) => Math.min(14, Math.max(1, 20 - zoom));
const toZoom = (level) => 20 - level;

const STYLE = {
  diocese: { strokeColor: '#111827', strokeWeight: 5, strokeOpacity: 0.9, fillOpacity: 0 },
  splitCasing: { strokeColor: '#ffffff', strokeWeight: 12, strokeOpacity: 0.9 }, // 굵은 선이 어떤 배경에서도 보이도록 흰 테두리
  split: { strokeColor: '#1d4ed8', strokeWeight: 7, strokeOpacity: 1 },
  parishArea: { strokeColor: '#475569', strokeWeight: 1, strokeOpacity: 0.75, fillColor: '#ffffff', fillOpacity: 0.01 },
  parishAreaHover: { strokeColor: '#0f172a', strokeWeight: 3, strokeOpacity: 1, fillColor: '#0f172a', fillOpacity: 0.15 },
  blink: { strokeColor: '#ef4444', strokeWeight: 5, strokeOpacity: 1, fillColor: '#ef4444', fillOpacity: 0.25 },
  districtFill: { strokeWeight: 0, strokeOpacity: 0, fillOpacity: 0.12 },
  districtLine: { strokeColor: '#c2410c', strokeWeight: 2.5, strokeOpacity: 0.95, strokeStyle: 'dash', fillOpacity: 0 },
  districtSelectedCasing: { strokeColor: '#ffffff', strokeWeight: 9, strokeOpacity: 0.9, fillOpacity: 0 },
  districtSelected: { strokeColor: '#ea580c', strokeWeight: 5, strokeOpacity: 1, fillColor: '#fb923c', fillOpacity: 0.18 }
};

// 켜고 끄는 도형 묶음 (Leaflet 의 layerGroup 역할). 꺼져 있을 때 추가한 도형은 지도에 올리지 않는다
class Group {
  constructor() {
    this.items = [];
    this.map = null;
    this.visible = true;
  }
  attach(map) {
    this.map = map;
    this.items.forEach((o) => o.setMap(this.visible ? map : null));
  }
  add(obj) {
    this.items.push(obj);
    if (this.map && this.visible) obj.setMap(this.map);
    return obj;
  }
  clear() {
    this.items.forEach((o) => o.setMap(null));
    this.items = [];
  }
  setVisible(on) {
    this.visible = on;
    this.items.forEach((o) => o.setMap(on && this.map ? this.map : null));
  }
}

const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export default function MapView({
  boundaries,
  districts,
  parishAreas,
  lodgings,
  layers,
  selectedDistrict,
  mapFocus,
  activeCode,
  draft,
  onSelectLodging
}) {
  const mapElRef = useRef(null);
  const kakaoRef = useRef(null); // window.kakao.maps
  const mapRef = useRef(null);
  const groups = useRef({
    boundary: new Group(),
    district: new Group(), // 지구 경계선 + 이름 (지구 경계 버튼)
    districtSelected: new Group(), // 선택한 지구 강조 (버튼과 상관없이 항상 표시)
    parishArea: new Group(),
    lodgings: new Group(),
    draft: new Group() // 저장 전 새 위치
  }).current;
  const markersRef = useRef({}); // lodging code → { position, show() }
  const areaByCodeRef = useRef(new Map()); // 본당 code → 관할구역 좌표
  const blinkRef = useRef({ polygon: null, timer: null });
  const tooltipRef = useRef(null); // 툴팁 하나를 돌려 쓴다
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [zoom, setZoom] = useState(10);
  const onSelectRef = useRef(onSelectLodging);
  onSelectRef.current = onSelectLodging;

  const latLng = (p) => new kakaoRef.current.LatLng(p[0], p[1]);
  const path = (coords) => coords.map(latLng);
  // 지구 좌표는 [다각형][고리][점] 또는 [고리][점] 이다. 카카오 Polygon 은 고리 배열을 받으므로 다각형별로 나눈다
  const polygonsOf = (coords) => (Array.isArray(coords[0]?.[0]?.[0]) ? coords : [coords]);

  // 툴팁: 마우스 위치(또는 마커 위)에 잠깐 띄운다
  const showTooltip = useCallback((position, html, offsetY = 12) => {
    const tip = tooltipRef.current;
    if (!tip) return;
    tip.el.innerHTML = html;
    tip.el.style.marginTop = `-${offsetY}px`;
    tip.overlay.setPosition(position);
    tip.overlay.setMap(mapRef.current);
  }, []);
  const hideTooltip = useCallback(() => tooltipRef.current?.overlay.setMap(null), []);

  // 도형에 마우스를 올리면 따라다니는 툴팁 (Leaflet 의 sticky tooltip)
  const bindHoverTooltip = useCallback(
    (shape, html, onOver, onOut) => {
      const { event } = kakaoRef.current;
      event.addListener(shape, 'mouseover', (e) => {
        showTooltip(e.latLng, html);
        onOver?.();
      });
      event.addListener(shape, 'mousemove', (e) => tooltipRef.current?.overlay.setPosition(e.latLng));
      event.addListener(shape, 'mouseout', () => {
        hideTooltip();
        onOut?.();
      });
    },
    [showTooltip, hideTooltip]
  );

  // 본당 경계를 잠깐 깜빡인다. 본당경계 레이어가 꺼져 있어도 보이도록 별도 다각형을 그렸다가 지운다
  const blinkParish = useCallback((code) => {
    const maps = kakaoRef.current;
    const map = mapRef.current;
    const area = areaByCodeRef.current.get(code);
    if (!maps || !map || !area) return;

    const prev = blinkRef.current;
    prev.polygon?.setMap(null);
    clearInterval(prev.timer);

    const polygon = new maps.Polygon({ path: area.map((p) => new maps.LatLng(p[0], p[1])), ...STYLE.blink, zIndex: Z.highlight });
    polygon.setMap(map);
    let step = 0;
    const timer = setInterval(() => {
      step++;
      if (step * BLINK_STEP >= BLINK_MS) {
        clearInterval(timer);
        polygon.setMap(null);
        blinkRef.current = { polygon: null, timer: null };
        return;
      }
      const dim = step % 2 === 1;
      polygon.setOptions({ strokeOpacity: dim ? 0.1 : 1, fillOpacity: dim ? 0.03 : STYLE.blink.fillOpacity });
    }, BLINK_STEP);
    blinkRef.current = { polygon, timer };
  }, []);

  // 지도는 한 번만 만든다 (SDK 를 불러온 뒤)
  useEffect(() => {
    let cancelled = false;
    let map = null;
    loadKakaoMaps()
      .then((maps) => {
        if (cancelled) return;
        kakaoRef.current = maps;
        map = new maps.Map(mapElRef.current, { center: new maps.LatLng(37.285, 127.22), level: toLevel(10) });
        map.addControl(new maps.MapTypeControl(), maps.ControlPosition.TOP); // 지도 / 스카이뷰
        map.addControl(new maps.ZoomControl(), maps.ControlPosition.RIGHT);
        maps.event.addListener(map, 'zoom_changed', () => setZoom(toZoom(map.getLevel())));

        const el = document.createElement('div');
        el.className = 'map-tooltip';
        tooltipRef.current = { el, overlay: new maps.CustomOverlay({ content: el, xAnchor: 0.5, yAnchor: 1, zIndex: Z.tooltip }) };

        mapRef.current = map;
        Object.values(groups).forEach((g) => g.attach(map));
        setZoom(toZoom(map.getLevel()));
        setReady(true);
      })
      .catch((err) => !cancelled && setLoadError(err.message));
    return () => {
      cancelled = true;
      clearInterval(blinkRef.current.timer);
      Object.values(groups).forEach((g) => g.clear());
    };
  }, [groups]);

  useEffect(() => {
    if (!ready) return;
    groups.boundary.setVisible(layers.boundary);
    groups.district.setVisible(layers.district);
    groups.parishArea.setVisible(layers.parishArea);
    groups.lodgings.setVisible(layers.lodgings);
  }, [ready, layers, groups]);

  // 교구 외곽선 / 대리구 구분선 (서버 /api/boundaries)
  useEffect(() => {
    if (!ready) return;
    const maps = kakaoRef.current;
    const g = groups.boundary;
    g.clear();

    boundaries
      .filter((b) => b.kind === 'diocese')
      .forEach((b) => {
        polygonsOf(b.coords).forEach((rings) =>
          g.add(new maps.Polygon({ path: rings.map(path), ...STYLE.diocese, zIndex: Z.boundary }))
        );
      });

    boundaries
      .filter((b) => b.kind === 'split')
      .forEach((b) => {
        const lines = Array.isArray(b.coords[0]?.[0]) ? b.coords : [b.coords];
        lines.forEach((line) => {
          g.add(new maps.Polyline({ path: path(line), ...STYLE.splitCasing, zIndex: Z.boundary }));
          const top = g.add(new maps.Polyline({ path: path(line), ...STYLE.split, zIndex: Z.boundary }));
          bindHoverTooltip(top, escapeHtml(b.name));
        });
      });
  }, [ready, boundaries, groups, bindHoverTooltip]);

  // 지구 경계선: 지구별 연한 채우기 + 주황 점선 + 지구 이름 (지구 경계 버튼으로 켜고 끈다)
  useEffect(() => {
    if (!ready) return;
    const maps = kakaoRef.current;
    const g = groups.district;
    g.clear();
    districts.forEach((d) => {
      if (!Array.isArray(d.coords) || d.coords.length === 0) return;
      polygonsOf(d.coords).forEach((rings) => {
        const fill = g.add(
          new maps.Polygon({ path: rings.map(path), ...STYLE.districtFill, fillColor: d.color || '#2563eb', zIndex: Z.district })
        );
        bindHoverTooltip(fill, `<strong>${escapeHtml(d.name)}</strong> (제${d.vicariate}대리구)`);
        g.add(new maps.Polygon({ path: rings.map(path), ...STYLE.districtLine, zIndex: Z.districtLine }));
      });
      if (d.name !== selectedDistrict) g.add(districtLabel(maps, d, false));
    });
  }, [ready, districts, selectedDistrict, groups, bindHoverTooltip]);

  // 선택한 지구: 굵은 주황 경계 + 이름. 지구 경계 버튼이 꺼져 있어도 보인다
  useEffect(() => {
    if (!ready) return;
    const maps = kakaoRef.current;
    const g = groups.districtSelected;
    g.clear();
    const d = districts.find((x) => x.name === selectedDistrict);
    if (!d || !Array.isArray(d.coords) || d.coords.length === 0) return;
    polygonsOf(d.coords).forEach((rings) => {
      g.add(new maps.Polygon({ path: rings.map(path), ...STYLE.districtSelectedCasing, zIndex: Z.districtSelected }));
      g.add(new maps.Polygon({ path: rings.map(path), ...STYLE.districtSelected, zIndex: Z.districtSelected }));
    });
    g.add(districtLabel(maps, d, true));
  }, [ready, districts, selectedDistrict, groups]);

  // 본당 관할구역 경계 (서버 /api/places/areas, 사이트의 range 데이터)
  useEffect(() => {
    if (!ready) return;
    const maps = kakaoRef.current;
    const g = groups.parishArea;
    g.clear();
    areaByCodeRef.current = new Map(parishAreas.map((a) => [a.code, a.area]));

    parishAreas.forEach((a) => {
      if (!Array.isArray(a.area) || a.area.length < 3) return;
      const label = `${escapeHtml(a.name)} · 제${a.vicariate}대리구 ${escapeHtml(a.districtName)}`;
      const poly = g.add(new maps.Polygon({ path: path(a.area), ...STYLE.parishArea, zIndex: Z.parishArea }));
      bindHoverTooltip(
        poly,
        label,
        () => poly.setOptions(STYLE.parishAreaHover),
        () => poly.setOptions(STYLE.parishArea)
      );
      maps.event.addListener(poly, 'click', () => blinkParish(a.code));
    });
  }, [ready, parishAreas, groups, bindHoverTooltip, blinkParish]);

  // 숙박시설 마커: 유형별 모양(성당 ●, 교구시설 ■, 지자체 ◆)과 색, 안에 수용 인원 숫자
  useEffect(() => {
    if (!ready) return;
    const maps = kakaoRef.current;
    const g = groups.lodgings;
    g.clear();
    markersRef.current = {};

    const size = zoom >= 13 ? 26 : zoom >= 11 ? 20 : 15;
    const fontSize = zoom >= 13 ? 11 : zoom >= 11 ? 10 : 8;

    lodgings.forEach((l) => {
      const info = CATEGORIES[l.category];
      const empty = l.total == null;
      const active = l.code === activeCode;
      const label = empty ? '' : l.total >= 10000 ? `${Math.round(l.total / 1000)}k` : String(l.total);
      const el = document.createElement('div');
      el.className = `lodging-marker shape-${info.shape}${empty ? ' empty' : ''}${active ? ' active' : ''}`;
      el.style.cssText = `--cat:${info.color};min-width:${size}px;height:${size}px;font-size:${fontSize}px;`;
      el.innerHTML = `<span>${label}</span>`;

      const detail =
        l.category === 'parish'
          ? `홈스테이 ${fmt(l.homestay)} · 성당스테이 ${fmt(l.churchstay)}`
          : `수용 인원 ${fmt(l.capacity)}`;
      const tip =
        `<strong>${escapeHtml(l.name)}</strong> <span style="color:${info.color}">[${info.label}]</span><br/>` +
        `${empty ? '인원 미입력' : `<b>${fmt(l.total)}명</b> (${detail})`}`;
      const position = new maps.LatLng(l.lat, l.lng);
      const show = () => showTooltip(position, tip, size / 2 + 4);

      el.addEventListener('mouseenter', show);
      el.addEventListener('mouseleave', hideTooltip);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectRef.current(l);
        if (l.placeCode) blinkParish(l.placeCode);
      });

      g.add(
        new maps.CustomOverlay({
          position,
          content: el,
          xAnchor: 0.5,
          yAnchor: 0.5,
          zIndex: active ? Z.lodgingActive : l.category === 'parish' ? Z.lodging : Z.lodgingDiocese,
          clickable: true
        })
      );
      markersRef.current[l.code] = { position, show };
    });
  }, [ready, lodgings, zoom, activeCode, groups, showTooltip, hideTooltip, blinkParish]);

  // 주소로 찾은 위치 (저장 전): 깜빡이는 표시
  useEffect(() => {
    if (!ready) return;
    const maps = kakaoRef.current;
    const g = groups.draft;
    g.clear();
    if (!draft) return;
    const info = CATEGORIES[draft.category];
    const el = document.createElement('div');
    el.className = `lodging-marker shape-${info.shape} draft`;
    el.style.cssText = `--cat:${info.color};min-width:26px;height:26px;pointer-events:none;`;
    el.innerHTML = '<span>+</span>';
    g.add(new maps.CustomOverlay({ position: new maps.LatLng(draft.lat, draft.lng), content: el, xAnchor: 0.5, yAnchor: 0.5, zIndex: Z.draft }));
  }, [ready, draft, groups]);

  useEffect(() => {
    const maps = kakaoRef.current;
    const map = mapRef.current;
    if (!ready || !map || !mapFocus?.center) return;

    const fitTo = (points, padding, maxZoom) => {
      const bounds = new maps.LatLngBounds();
      points.forEach((p) => bounds.extend(new maps.LatLng(p[0], p[1])));
      map.setBounds(bounds, padding, padding, padding, padding);
      if (map.getLevel() < toLevel(maxZoom)) map.setLevel(toLevel(maxZoom), { anchor: bounds.getCenter() });
    };

    // 사이드바에서 본당을 고른 경우 (mapFocus.placeCode): 관할구역 전체가 보이게 맞춘 뒤 경계를 깜빡인다
    const area = mapFocus.placeCode && areaByCodeRef.current.get(mapFocus.placeCode);

    // 지구를 고른 경우: 지구 경계 전체가 보이게 맞춘다
    const district = mapFocus.districtCode && districts.find((d) => d.code === mapFocus.districtCode);
    if (district?.coords?.length) {
      fitTo(district.coords.flat(Array.isArray(district.coords[0]?.[0]?.[0]) ? 2 : 1), 30, 13);
      return;
    }

    if (area) fitTo(area, 40, 15);
    else {
      map.setLevel(toLevel(mapFocus.zoom || 11));
      map.setCenter(new maps.LatLng(mapFocus.center[0], mapFocus.center[1]));
    }
    if (mapFocus.lodgingCode) markersRef.current[mapFocus.lodgingCode]?.show();
    if (area) blinkParish(mapFocus.placeCode);
  }, [ready, mapFocus, blinkParish]); // districts 는 일부러 제외: 데이터가 늦게 와도 지도를 다시 옮기지 않는다

  return (
    <div className="map-canvas">
      <div ref={mapElRef} className="map-inner" />
      {loadError && <div className="map-error">{loadError}</div>}
    </div>
  );
}

// 지구 이름 라벨
function districtLabel(maps, d, selected) {
  const el = document.createElement('span');
  el.className = `district-label${selected ? ' selected' : ''}`;
  el.textContent = d.name;
  return new maps.CustomOverlay({
    position: new maps.LatLng(d.center[0], d.center[1]),
    content: el,
    xAnchor: 0.5,
    yAnchor: 0.5,
    zIndex: Z.districtLabel
  });
}
