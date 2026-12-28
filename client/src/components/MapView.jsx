// client/src/components/MapView.jsx
// MapLibre GL 로 그리는 지도: 교구·대리구 경계, 지구 경계, 본당 관할구역, 숙박시설 마커
// 배경지도: OpenFreeMap(OpenStreetMap 자료) 벡터 지도. 이미지가 아니라 자료로 받아 그리므로
//   도로번호 표지만 끄고(cleanBaseStyle), 글자를 한글로 바꾸고, 지구 경계 모드에서 배경만 회색으로 바꿀 수 있다
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Map as MapLibreMap, Marker, NavigationControl, AttributionControl, LngLatBounds, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre 6 은 지도 계산용 worker 파일을 따로 불러온다. Vite 가 그 파일을 빌드 결과에 넣고 주소를 알려 주도록
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { CATEGORIES, fmt } from '../lodging';

setWorkerUrl(maplibreWorkerUrl);

// 배경지도 스타일 (키 없이 쓰는 무료 지도). 다른 OpenMapTiles 스타일 주소로 바꿔도 된다
const BASE_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
// 한글 글자는 지도 서버의 글꼴 대신 이 컴퓨터 글꼴로 그린다
const KOREAN_FONT = "'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";

// 마커·라벨·툴팁(HTML)이 겹치는 순서 (클수록 위). 선·면은 아래 OVERLAY_LAYERS 의 순서대로 겹친다
const Z = { districtLabel: 7, lodging: 10, lodgingDiocese: 11, lodgingActive: 12, draft: 13, tooltip: 20 };

// 본당 클릭 시 경계 깜빡임: 0.4초 간격으로 6번 (2.4초)
const BLINK_MS = 2400;
const BLINK_STEP = 400;

// 화면 코드는 Leaflet 식 확대 단계(zoom, 클수록 가까움)로 이야기한다.
// MapLibre 는 같은 축척이 Leaflet 보다 1 작다 (타일이 512px)
const toMl = (zoom) => zoom - 1;
const fromMl = (z) => z + 1;

// 처음 화면: 수원교구의 동서(서쪽 끝 ~ 동쪽 끝) 폭을 화면 가로에 맞춘다
// 지도를 끌어 옮길 수 있는 범위: 교구 경계보다 사방으로 이만큼(경계 폭·높이의 비율) 넓힌 곳까지
const HOME_MARGIN = 0.10;
// 동서 폭이 꼭 맞는 단계에서 이만큼 더 확대해서 시작한다 (음수면 그만큼 더 넓게 = 축소해서 시작)
const HOME_ZOOM_IN = 0;
// 동서 폭이 꼭 맞는 단계보다 이만큼 더 축소할 수 있다
const HOME_ZOOM_OUT = 1;

const hover = ['boolean', ['feature-state', 'hover'], false];
const ROUND = { 'line-join': 'round', 'line-cap': 'round' };

// 선·면 레이어. 배열 순서 = 겹치는 순서 (뒤가 위):
// 지구 채우기 → 본당 경계 → 지구 경계선 → 교구/대리구 경계선 → 선택한 지구 강조 → 깜빡임 강조
const OVERLAY_LAYERS = [
  // 지구 경계 모드는 바탕이 회색이라 채우기를 조금 진하게
  { id: 'district-fill', type: 'fill', source: 'district', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.2 } },
  {
    id: 'parish-fill', type: 'fill', source: 'parish',
    paint: { 'fill-color': ['case', hover, '#0f172a', '#ffffff'], 'fill-opacity': ['case', hover, 0.15, 0.01] }
  },
  {
    id: 'parish-line', type: 'line', source: 'parish', layout: ROUND,
    paint: { 'line-color': ['case', hover, '#0f172a', '#475569'], 'line-width': ['case', hover, 3, 1], 'line-opacity': ['case', hover, 1, 0.75] }
  },
  // 지구 경계선: 다른 선·마커와 겹치지 않는 장미색 실선 + 흰 테두리 (회색 바탕에서도 분명하게)
  { id: 'district-casing', type: 'line', source: 'district', layout: ROUND, paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.9 } },
  { id: 'district-line', type: 'line', source: 'district', layout: ROUND, paint: { 'line-color': '#e11d48', 'line-width': 4 } },
  { id: 'diocese-line', type: 'line', source: 'diocese', layout: ROUND, paint: { 'line-color': '#111827', 'line-width': 5, 'line-opacity': 0.9 } },
  // 굵은 대리구 구분선이 어떤 배경에서도 보이도록 흰 테두리
  { id: 'split-casing', type: 'line', source: 'split', layout: ROUND, paint: { 'line-color': '#ffffff', 'line-width': 12, 'line-opacity': 0.9 } },
  { id: 'split-line', type: 'line', source: 'split', layout: ROUND, paint: { 'line-color': '#1d4ed8', 'line-width': 7 } },
  { id: 'selected-fill', type: 'fill', source: 'selected', paint: { 'fill-color': '#fb923c', 'fill-opacity': 0.18 } },
  { id: 'selected-casing', type: 'line', source: 'selected', layout: ROUND, paint: { 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': 0.9 } },
  { id: 'selected-line', type: 'line', source: 'selected', layout: ROUND, paint: { 'line-color': '#ea580c', 'line-width': 5 } },
  { id: 'blink-fill', type: 'fill', source: 'blink', paint: { 'fill-color': '#ef4444', 'fill-opacity': 0.25 } },
  { id: 'blink-line', type: 'line', source: 'blink', layout: ROUND, paint: { 'line-color': '#ef4444', 'line-width': 5 } }
];
const SOURCES = ['district', 'parish', 'diocese', 'split', 'selected', 'blink'];
// 켜고 끄는 버튼별 레이어
const GROUP_LAYERS = {
  boundary: ['diocese-line', 'split-casing', 'split-line'],
  district: ['district-fill', 'district-casing', 'district-line'],
  parishArea: ['parish-fill', 'parish-line']
};
// 마우스를 올리면 툴팁이 뜨는 레이어 (위에 있는 것이 먼저)
const HOVER_LAYERS = ['split-line', 'parish-fill', 'district-fill'];

// ───────── 배경지도 스타일 손질 ─────────

// 지도 서버에서 받은 스타일을 지도에 올리기 전에 고친다
//  1. 도로번호 표지(고속도로·국도 번호)를 끈다: 'shield' 레이어, 또는 글자가 도로번호(ref)뿐인 레이어
//  2. 지명·도로 이름을 한글로만 쓴다 (원래는 'Suwon 수원' 처럼 로마자와 같이 나옴)
function cleanBaseStyle(style) {
  style.layers = style.layers.map((layer) => {
    const field = layer.layout?.['text-field'];
    if (layer.type !== 'symbol' || !field) return layer;
    const text = JSON.stringify(field);
    if (layer.id.includes('shield') || (text.includes('"ref"') && !text.includes('name'))) {
      return { ...layer, layout: { ...layer.layout, visibility: 'none' } };
    }
    if (text.includes('name')) {
      return {
        ...layer,
        layout: { ...layer.layout, 'text-field': ['coalesce', ['get', 'name:ko'], ['get', 'name:nonlatin'], ['get', 'name']] }
      };
    }
    return layer;
  });
  return style;
}

// 색 글자('#fc8', 'hsl(...)', 'rgba(...)')를 같은 밝기의 회색으로. 색이 아닌 글자('motorway' 등)는 그대로
let colorCtx = null;
function grayColor(str) {
  colorCtx ??= document.createElement('canvas').getContext('2d');
  const probe = '#010203';
  colorCtx.fillStyle = probe;
  colorCtx.fillStyle = str;
  const v = colorCtx.fillStyle; // '#rrggbb' 또는 'rgba(r, g, b, a)' 로 바뀐다
  if (v === probe && str.toLowerCase() !== probe) return str;
  let r, g, b, a = 1;
  if (v.startsWith('#')) [r, g, b] = [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
  else [r, g, b, a = 1] = v.match(/[\d.]+/g).map(Number);
  const y = Math.min(255, Math.round((0.299 * r + 0.587 * g + 0.114 * b) * 1.05));
  return `rgba(${y}, ${y}, ${y}, ${a})`;
}
// 식(expression) 안에 들어 있는 색까지 모두 회색으로
const grayDeep = (v) =>
  typeof v === 'string' ? grayColor(v)
    : Array.isArray(v) ? v.map(grayDeep)
      : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, grayDeep(x)]))
        : v;

// 배경지도 레이어만 회색 ↔ 원래 색 (경계선·마커는 그대로)
function setBaseGray(map, baseLayers, on) {
  baseLayers.forEach((layer) => {
    if (!map.getLayer(layer.id)) return;
    Object.entries(layer.paint || {}).forEach(([prop, value]) => {
      if (prop.includes('color')) map.setPaintProperty(layer.id, prop, on ? grayDeep(value) : value);
    });
    if (layer.type === 'raster') map.setPaintProperty(layer.id, 'raster-saturation', on ? -1 : layer.paint?.['raster-saturation'] ?? 0);
  });
}

// ───────── 자료 → GeoJSON (서버 좌표는 [위도, 경도], GeoJSON 은 [경도, 위도]) ─────────

const lngLat = (p) => [p[1], p[0]];
const closeRing = (points) => {
  const ring = points.map(lngLat);
  const [first, last] = [ring[0], ring[ring.length - 1]];
  if (first && (first[0] !== last[0] || first[1] !== last[1])) ring.push(first);
  return ring;
};
// 지구·교구 좌표는 [다각형][고리][점] 또는 [고리][점] 이다. 다각형 하나 = 고리 배열 (첫 고리가 바깥, 나머지는 구멍)
const polygonsOf = (coords) => (Array.isArray(coords[0]?.[0]?.[0]) ? coords : [coords]);
const multiPolygon = (coords) => ({ type: 'MultiPolygon', coordinates: polygonsOf(coords).map((rings) => rings.map(closeRing)) });
const feature = (geometry, properties = {}, id) => ({ type: 'Feature', id, geometry, properties });
const collection = (features = []) => ({ type: 'FeatureCollection', features });

const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// HTML 마커: MapLibre 가 위치를 잡느라 transform 을 덮어쓰므로, 모양(마름모 회전 등)은 안쪽 요소에 둔다
function htmlMarker(inner, position, zIndex, { interactive = true, anchor = 'center' } = {}) {
  const wrap = document.createElement('div');
  wrap.style.zIndex = zIndex;
  if (!interactive) wrap.style.pointerEvents = 'none';
  wrap.appendChild(inner);
  return new Marker({ element: wrap, anchor }).setLngLat(position);
}

// 켜고 끄는 HTML 마커 묶음. 꺼져 있을 때 추가한 마커는 지도에 올리지 않는다
class Group {
  constructor() {
    this.items = [];
    this.map = null;
    this.visible = true;
  }
  attach(map) {
    this.map = map;
    if (this.visible) this.items.forEach((m) => m.addTo(map));
  }
  add(marker) {
    this.items.push(marker);
    if (this.map && this.visible) marker.addTo(this.map);
    return marker;
  }
  clear() {
    this.items.forEach((m) => m.remove());
    this.items = [];
  }
  setVisible(on) {
    if (on === this.visible) return;
    this.visible = on;
    this.items.forEach((m) => (on && this.map ? m.addTo(this.map) : m.remove()));
  }
}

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
  const mapRef = useRef(null);
  const baseLayersRef = useRef([]); // 배경지도 레이어 (회색으로 바꿀 대상, 원래 색 보관)
  const groups = useRef({
    districtLabel: new Group(), // 지구 이름 (지구 경계 버튼)
    selectedLabel: new Group(), // 선택한 지구 이름 (항상 표시)
    lodgings: new Group(),
    draft: new Group() // 저장 전 새 위치
  }).current;
  const markersRef = useRef({}); // lodging code → { position, show() }
  const areaByCodeRef = useRef(new Map()); // 본당 code → 관할구역 좌표
  const blinkRef = useRef({ timer: null });
  const tooltipRef = useRef(null); // 툴팁 하나를 돌려 쓴다
  const homeRef = useRef(null); // 처음 화면 범위 { south, west, north, east } (교구 경계 + 여백)
  const homeFittedRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [zoom, setZoom] = useState(10); // Leaflet 식 확대 단계 (정수)
  const onSelectRef = useRef(onSelectLodging);
  onSelectRef.current = onSelectLodging;

  const setData = (source, data) => mapRef.current?.getSource(source)?.setData(data);

  // 툴팁: 마우스 위치(또는 마커 위)에 잠깐 띄운다
  const showTooltip = useCallback((position, html, offsetY = 12) => {
    const tip = tooltipRef.current;
    if (!tip) return;
    tip.el.innerHTML = html;
    tip.marker.setOffset([0, -offsetY]).setLngLat(position);
    if (!tip.shown) tip.marker.addTo(mapRef.current);
    tip.shown = true;
  }, []);
  const hideTooltip = useCallback(() => {
    const tip = tooltipRef.current;
    if (!tip?.shown) return;
    tip.marker.remove();
    tip.shown = false;
  }, []);

  // 본당 경계를 잠깐 깜빡인다. 본당경계 레이어가 꺼져 있어도 보이도록 별도 레이어(blink)에 그렸다가 지운다
  const blinkParish = useCallback((code) => {
    const map = mapRef.current;
    const area = areaByCodeRef.current.get(code);
    if (!map || !area) return;

    clearInterval(blinkRef.current.timer);
    const setDim = (dim) => {
      map.setPaintProperty('blink-line', 'line-opacity', dim ? 0.1 : 1);
      map.setPaintProperty('blink-fill', 'fill-opacity', dim ? 0.03 : 0.25);
    };
    setDim(false);
    setData('blink', collection([feature({ type: 'Polygon', coordinates: [closeRing(area)] })]));
    let step = 0;
    const timer = setInterval(() => {
      step++;
      if (step * BLINK_STEP >= BLINK_MS) {
        clearInterval(timer);
        setData('blink', collection());
        blinkRef.current = { timer: null };
        return;
      }
      setDim(step % 2 === 1);
    }, BLINK_STEP);
    blinkRef.current = { timer };
  }, []);

  // 지도는 한 번만 만든다
  useEffect(() => {
    const map = new MapLibreMap({
      container: mapElRef.current,
      style: BASE_STYLE,
      transformStyle: (_prev, next) => cleanBaseStyle(next),
      center: [127.22, 37.285],
      zoom: toMl(10),
      localIdeographFontFamily: KOREAN_FONT,
      dragRotate: false, // 회전·기울이기는 쓰지 않는다
      pitchWithRotate: false,
      touchPitch: false,
      attributionControl: false
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new NavigationControl({ showCompass: false }), 'top-left'); // 확대·축소 (오른쪽 위는 지구 경계 버튼 자리)
    map.addControl(new AttributionControl({ compact: true }), 'bottom-left'); // 지도 출처 (오른쪽 아래는 범례 자리)
    mapRef.current = map;

    let loaded = false;
    map.on('error', (e) => {
      // 타일 몇 장이 늦는 것은 무시하고, 지도 자체를 못 불러왔을 때만 알린다
      if (!loaded) setLoadError(`배경지도를 불러오지 못했습니다 (${e.error?.message || '네트워크 확인'})`);
    });

    map.on('load', () => {
      loaded = true;
      setLoadError('');
      baseLayersRef.current = map.getStyle().layers;
      SOURCES.forEach((id) => map.addSource(id, { type: 'geojson', data: collection() }));
      OVERLAY_LAYERS.forEach((layer) => map.addLayer(layer));

      const el = document.createElement('div');
      el.className = 'map-tooltip';
      tooltipRef.current = { el, shown: false, marker: htmlMarker(el, [0, 0], Z.tooltip, { interactive: false, anchor: 'bottom' }) };

      // 도형 툴팁과 본당 강조: 마우스 아래 가장 위에 있는 도형 하나만
      let hovered = null; // 마우스가 올라간 본당 feature id
      const setHovered = (id) => {
        if (hovered === id) return;
        if (hovered != null) map.setFeatureState({ source: 'parish', id: hovered }, { hover: false });
        if (id != null) map.setFeatureState({ source: 'parish', id }, { hover: true });
        hovered = id;
      };
      const topShape = (point) => map.queryRenderedFeatures(point, { layers: HOVER_LAYERS })[0];
      map.on('mousemove', (e) => {
        // 마커 위에서는 마커가 툴팁을 띄운다
        if (e.originalEvent.target !== map.getCanvas()) return setHovered(null);
        const f = topShape(e.point);
        const parish = f?.layer.id === 'parish-fill';
        setHovered(parish ? f.id : null);
        map.getCanvas().style.cursor = parish ? 'pointer' : '';
        if (f?.properties.tip) showTooltip(e.lngLat, f.properties.tip);
        else hideTooltip();
      });
      map.getCanvas().addEventListener('mouseleave', () => {
        setHovered(null);
        hideTooltip();
      });
      map.on('click', (e) => {
        const f = topShape(e.point);
        if (f?.layer.id === 'parish-fill') blinkParish(f.properties.code);
      });

      // 지도 가운데가 처음 화면 범위 밖으로 나가면 범위 끝으로 되돌린다
      map.on('moveend', () => {
        const h = homeRef.current;
        if (!h) return;
        const c = map.getCenter();
        const lat = Math.min(h.north, Math.max(h.south, c.lat));
        const lng = Math.min(h.east, Math.max(h.west, c.lng));
        if (lat !== c.lat || lng !== c.lng) map.easeTo({ center: [lng, lat], duration: 200 });
      });
      map.on('zoomend', () => setZoom(Math.floor(fromMl(map.getZoom()))));

      Object.values(groups).forEach((g) => g.attach(map));
      setZoom(Math.floor(fromMl(map.getZoom())));
      setReady(true);
    });

    return () => {
      clearInterval(blinkRef.current.timer);
      Object.values(groups).forEach((g) => g.clear());
      map.remove();
      mapRef.current = null;
    };
  }, [groups, showTooltip, hideTooltip, blinkParish]);

  // 버튼으로 켜고 끄기
  useEffect(() => {
    if (!ready) return;
    const map = mapRef.current;
    const show = (group, on) =>
      GROUP_LAYERS[group].forEach((id) => map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'));
    show('boundary', layers.boundary);
    show('district', layers.district);
    groups.districtLabel.setVisible(layers.district);
    // 지구 경계 모드: 본당(성당) 구분 없이 지구 경계만 보이도록 본당 경계를 숨긴다
    show('parishArea', layers.parishArea && !layers.district);
    groups.lodgings.setVisible(layers.lodgings);
  }, [ready, layers, groups]);

  // 지구 경계 모드: 바탕 지도만 회색으로. 경계선·마커는 색을 유지한다
  useEffect(() => {
    if (!ready) return;
    setBaseGray(mapRef.current, baseLayersRef.current, layers.district);
  }, [ready, layers.district]);

  // 처음 화면으로: 교구의 동서 폭을 화면 가로에 꼭 맞춘다
  const fitHome = useCallback(() => {
    const map = mapRef.current;
    const h = homeRef.current;
    if (!map || !h) return false;
    // 높이 없이 동서 폭만 있는 범위를 맞추면 가로가 꽉 차는 단계가 된다 (남북은 화면 높이를 넘으면 잘림)
    const mid = (h.dioceseSouth + h.dioceseNorth) / 2;
    const cam = map.cameraForBounds([[h.dioceseWest, mid], [h.dioceseEast, mid]], { padding: 0 });
    if (!cam) return false;
    h.fitZoom = cam.zoom; // 동서 폭이 꼭 맞는 단계 (MapLibre 단계)
    map.jumpTo({ center: cam.center, zoom: cam.zoom + HOME_ZOOM_IN });
    return true;
  }, []);

  // 교구 경계가 오면 처음 화면 범위를 정하고, 한 번만 그 범위로 맞춘 뒤 축소 한도를 정한다
  useEffect(() => {
    if (!ready || homeFittedRef.current) return;
    const diocese = boundaries.find((b) => b.kind === 'diocese');
    if (!diocese) return;
    const points = diocese.coords.flat(Array.isArray(diocese.coords[0]?.[0]?.[0]) ? 2 : 1);
    if (!points.length) return;
    const lats = points.map((p) => p[0]);
    const lngs = points.map((p) => p[1]);
    const [south, north, west, east] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
    const dLat = (north - south) * HOME_MARGIN;
    const dLng = (east - west) * HOME_MARGIN;
    homeRef.current = {
      // 끌어 옮길 수 있는 범위 (교구 경계 + 여백)
      south: south - dLat, north: north + dLat, west: west - dLng, east: east + dLng,
      // 처음 화면에 맞출 교구 경계
      dioceseSouth: south, dioceseNorth: north, dioceseWest: west, dioceseEast: east
    };
    if (!fitHome()) return;
    mapRef.current.setMinZoom(homeRef.current.fitZoom - HOME_ZOOM_OUT);
    homeFittedRef.current = true;
  }, [ready, boundaries, fitHome]);

  // 교구 외곽선 / 대리구 구분선 (서버 /api/boundaries)
  useEffect(() => {
    if (!ready) return;
    setData('diocese', collection(boundaries.filter((b) => b.kind === 'diocese').map((b) => feature(multiPolygon(b.coords)))));
    setData(
      'split',
      collection(
        boundaries
          .filter((b) => b.kind === 'split')
          .map((b) => {
            const lines = Array.isArray(b.coords[0]?.[0]) ? b.coords : [b.coords];
            return feature({ type: 'MultiLineString', coordinates: lines.map((l) => l.map(lngLat)) }, { tip: escapeHtml(b.name) });
          })
      )
    );
  }, [ready, boundaries]);

  // 지구 경계선: 지구별 연한 채우기 + 장미색 실선 + 지구 이름 (지구 경계 버튼으로 켜고 끈다)
  useEffect(() => {
    if (!ready) return;
    const valid = districts.filter((d) => Array.isArray(d.coords) && d.coords.length > 0);
    setData(
      'district',
      collection(
        valid.map((d) =>
          feature(multiPolygon(d.coords), {
            color: d.color || '#2563eb',
            tip: `<strong>${escapeHtml(d.name)}</strong> (제${d.vicariate}대리구)`
          })
        )
      )
    );
    const g = groups.districtLabel;
    g.clear();
    valid.forEach((d) => {
      if (d.name !== selectedDistrict && d.center) g.add(districtLabel(d, false));
    });
  }, [ready, districts, selectedDistrict, groups]);

  // 선택한 지구: 굵은 주황 경계 + 이름. 지구 경계 버튼이 꺼져 있어도 보인다
  useEffect(() => {
    if (!ready) return;
    const g = groups.selectedLabel;
    g.clear();
    const d = districts.find((x) => x.name === selectedDistrict);
    if (!d || !Array.isArray(d.coords) || d.coords.length === 0) {
      setData('selected', collection());
      return;
    }
    setData('selected', collection([feature(multiPolygon(d.coords))]));
    if (d.center) g.add(districtLabel(d, true));
  }, [ready, districts, selectedDistrict, groups]);

  // 본당 관할구역 경계 (서버 /api/places/areas, 사이트의 range 데이터)
  useEffect(() => {
    if (!ready) return;
    areaByCodeRef.current = new Map(parishAreas.map((a) => [a.code, a.area]));
    setData(
      'parish',
      collection(
        parishAreas
          .filter((a) => Array.isArray(a.area) && a.area.length >= 3)
          // 마우스를 올렸을 때 강조(feature-state)하려면 숫자 id 가 필요하다
          .map((a, i) =>
            feature(
              { type: 'Polygon', coordinates: [closeRing(a.area)] },
              { code: a.code, tip: `${escapeHtml(a.name)} · 제${a.vicariate}대리구 ${escapeHtml(a.districtName)}` },
              i
            )
          )
      )
    );
  }, [ready, parishAreas]);

  // 숙박시설 마커: 유형별 모양(성당 ●, 교구시설 ■, 지자체 ◆)과 색, 안에 수용 인원 숫자
  useEffect(() => {
    if (!ready) return;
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
      const position = [l.lng, l.lat];
      const show = () => showTooltip(position, tip, size / 2 + 4);

      el.addEventListener('mouseenter', show);
      el.addEventListener('mouseleave', hideTooltip);
      el.addEventListener('click', (e) => {
        e.stopPropagation(); // 아래 본당 구역의 클릭으로 넘어가지 않게
        onSelectRef.current(l);
        if (l.placeCode) blinkParish(l.placeCode);
      });

      g.add(htmlMarker(el, position, active ? Z.lodgingActive : l.category === 'parish' ? Z.lodging : Z.lodgingDiocese));
      markersRef.current[l.code] = { position, show };
    });
  }, [ready, lodgings, zoom, activeCode, groups, showTooltip, hideTooltip, blinkParish]);

  // 주소로 찾은 위치 (저장 전): 깜빡이는 표시
  useEffect(() => {
    if (!ready) return;
    const g = groups.draft;
    g.clear();
    if (!draft) return;
    const info = CATEGORIES[draft.category];
    const el = document.createElement('div');
    el.className = `lodging-marker shape-${info.shape} draft`;
    el.style.cssText = `--cat:${info.color};min-width:26px;height:26px;`;
    el.innerHTML = '<span>+</span>';
    g.add(htmlMarker(el, [draft.lng, draft.lat], Z.draft, { interactive: false }));
  }, [ready, draft, groups]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !mapFocus?.center) return;

    // 처음 화면 (시작, 처음으로 버튼): 교구 경계 범위가 준비됐으면 거기에 맞춘다
    if (mapFocus.home && fitHome()) return;

    // 구역이 작아 너무 가깝게 확대되지 않도록 maxZoom 까지만
    const fitTo = (points, padding, maxZoom) => {
      const bounds = new LngLatBounds();
      points.forEach((p) => bounds.extend(lngLat(p)));
      map.fitBounds(bounds, { padding, maxZoom: toMl(maxZoom), duration: 500 });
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
    else map.easeTo({ center: lngLat(mapFocus.center), zoom: toMl(mapFocus.zoom || 11), duration: 500 });
    if (mapFocus.lodgingCode) markersRef.current[mapFocus.lodgingCode]?.show();
    if (area) blinkParish(mapFocus.placeCode);
  }, [ready, mapFocus, blinkParish, fitHome]); // districts 는 일부러 제외: 데이터가 늦게 와도 지도를 다시 옮기지 않는다

  return (
    <div className="map-canvas">
      <div ref={mapElRef} className="map-inner" />
      {loadError && <div className="map-error">{loadError}</div>}
    </div>
  );
}

// 지구 이름 라벨
function districtLabel(d, selected) {
  const el = document.createElement('span');
  el.className = `district-label${selected ? ' selected' : ''}`;
  el.textContent = d.name;
  return htmlMarker(el, lngLat(d.center), Z.districtLabel, { interactive: false });
}
