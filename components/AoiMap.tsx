"use client";

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

/** OSMラスタタイルを使う最小構成のスタイル（03_spec_terralens.md: MapLibre+OSM） */
const OSM_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "&copy; OpenStreetMap contributors",
    },
  },
  layers: [{ id: "osm", type: "raster", source: "osm" }],
};

export interface AoiMapProps {
  centerLat: number;
  centerLon: number;
  onSelect: (lat: number, lon: number) => void;
}

export default function AoiMap({ centerLat, centerLon, onSelect }: AoiMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OSM_STYLE,
      center: [centerLon, centerLat],
      zoom: 12,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    const marker = new maplibregl.Marker({ color: "#ffb400" })
      .setLngLat([centerLon, centerLat])
      .addTo(map);

    map.on("click", (e) => {
      marker.setLngLat(e.lngLat);
      onSelect(e.lngLat.lat, e.lngLat.lng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // 初回マウント時のみ初期化（centerLat/Lonの変化での再初期化はしない。
    // ピン移動はonSelect経由の外部stateで別途同期する）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 外部（プリセットボタン等）からcenterLat/Lonが変わったらピンと表示位置を追従させる
  useEffect(() => {
    if (mapRef.current && markerRef.current) {
      markerRef.current.setLngLat([centerLon, centerLat]);
      mapRef.current.flyTo({ center: [centerLon, centerLat], zoom: mapRef.current.getZoom() });
    }
  }, [centerLat, centerLon]);

  return (
    <div
      ref={containerRef}
      className="h-[360px] w-full overflow-hidden rounded-lg border border-[var(--hairline)]"
    />
  );
}
