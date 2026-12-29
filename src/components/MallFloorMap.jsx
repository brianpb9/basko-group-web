import React, { useState, useMemo, useEffect } from 'react';
import { MapPin, Compass, ExternalLink, ArrowRight, Sparkles, Navigation } from 'lucide-react';
import { getTenantBrandInfo } from '../data/tenantBrands.js';

const FLOOR_BLUEPRINTS = {
  'basko-city-mall': {
    label: 'Denah Interaktif Basko City Mall · Jl. Bypass KM 9',
    facilities: ['Atrium Maroko', 'Parkir 4 Hektare', 'Musholla & Nursery', 'Akses Resort Lt. 3–4'],
    floors: [
      {
        code: 'GF',
        title: 'Lantai Dasar (GF)',
        subtitle: 'Fashion Global, Hypermart, Gadget & Promenade Kopi',
        zones: [
          {
            id: 'bcm-gf-fashion',
            label: 'LifeWear & Sport',
            short: 'Uniqlo · Adidas · Skechers',
            x: 18, y: 18, w: 192, h: 106,
            accent: '#b08630',
            wayfinding: 'Sayap Barat · Pintu Utama Drop-Off Bypass',
            keywords: ['uniqlo', 'adidas', 'skechers', 'crocs', 'oh!some', 'sport station', 'polo']
          },
          {
            id: 'bcm-gf-atrium',
            label: 'Atrium & Tech',
            short: 'Samsung · Digimap · Palace',
            x: 224, y: 18, w: 192, h: 106,
            accent: '#1d4ed8',
            wayfinding: 'Atrium Tengah · Eskalator & Event Plaza',
            keywords: ['samsung', 'digimap', 'the palace', 'samsonite', 'giordano', 'c&f', 'iqos']
          },
          {
            id: 'bcm-gf-hyper',
            label: 'Hypermart & Optik',
            short: 'Hypermart · Optik Melawai',
            x: 430, y: 18, w: 192, h: 106,
            accent: '#0052a5',
            wayfinding: 'Sayap Timur · Akses Parkir Langsung',
            keywords: ['hypermart', 'optik melawai', 'optik tunggal']
          },
          {
            id: 'bcm-gf-culinary',
            label: 'Promenade Kuliner & Kafe',
            short: 'Fore Coffee · Djournal · Ichiban Sushi · Solaria',
            x: 18, y: 168, w: 604, h: 88,
            accent: '#0f766e',
            wayfinding: 'Koridor Selatan · Teras Kuliner & Kopi',
            keywords: ['fore coffee', 'djournal', 'ichiban sushi', 'solaria', 'a&w', "d'cost", 'ta wan', 'chatime', 'mixue', "roti'o", 'ramen 1']
          }
        ]
      },
      {
        code: '1F',
        title: 'Lantai 1 (1F)',
        subtitle: 'Beauty Gallery, Home Living, Fashion & Funworld',
        zones: [
          {
            id: 'bcm-1f-beauty',
            label: 'Beauty & Wellness',
            short: 'Sociolla · Watsons · Guardian',
            x: 18, y: 18, w: 192, h: 106,
            accent: '#db2777',
            wayfinding: 'Sayap Barat Lt. 1 · Dekat Eskalator Utara',
            keywords: ['sociolla', 'watsons', 'guardian', 'azwa']
          },
          {
            id: 'bcm-1f-home',
            label: 'Home & Gadget',
            short: 'Selma · Erafone · Miniso',
            x: 224, y: 18, w: 192, h: 106,
            accent: '#1d4ed8',
            wayfinding: 'Koridor Tengah Lt. 1 · Akses Lift Utama',
            keywords: ['selma', 'erafone', 'miniso', 'playworks', 'zoom watch']
          },
          {
            id: 'bcm-1f-fashion',
            label: 'Fashion & Kids',
            short: 'Cardinal · Executive · Kidz',
            x: 430, y: 18, w: 192, h: 106,
            accent: '#b08630',
            wayfinding: 'Sayap Timur Lt. 1 · Galeri Busana Keluarga',
            keywords: ['cardinal', 'executive', 'celcius', 'kidz station', 'urban&co', 'triset', 'oxygen', 'logo jeans', 'andrew smith']
          },
          {
            id: 'bcm-1f-play',
            label: 'Funworld & Kuliner 1F',
            short: "Funworld · The People's Cafe · Haraku Ramen · XXI Cafe",
            x: 18, y: 168, w: 604, h: 88,
            accent: '#0f766e',
            wayfinding: 'Koridor Selatan Lt. 1 · Area Keluarga & Kafe',
            keywords: ['funworld', "the people's cafe", 'haraku', 'bakso lapangan', 'cabe merah', 'shigeru', 'xxi cafe', 'sour sally']
          }
        ]
      },
      {
        code: '2F',
        title: 'Lantai 2 (2F)',
        subtitle: 'Cinema XXI & The Premiere, Bowling & Sky Resort Access',
        zones: [
          {
            id: 'bcm-2f-xxi',
            label: 'Cinema XXI & The Premiere',
            short: '5 Studio · 913 Kursi · Unit 2F 12',
            x: 18, y: 18, w: 294, h: 106,
            accent: '#b08630',
            wayfinding: 'Sayap Barat Lt. 2 · Lobi Bioskop Utama',
            keywords: ['cinema xxi', 'photomatter']
          },
          {
            id: 'bcm-2f-bowling',
            label: 'Funworld Bowling & Kids',
            short: 'Bowling · FuniFun! · Kidzlandia',
            x: 328, y: 18, w: 294, h: 106,
            accent: '#1d4ed8',
            wayfinding: 'Sayap Timur Lt. 2 · Zona Hiburan Keluarga',
            keywords: ['funworld bowling', 'funifun', 'kidzlandia']
          },
          {
            id: 'bcm-2f-lifestyle',
            label: 'Lifestyle & Akses Resort',
            short: 'Blibli · Elzatta · Gabino · Lift Basko City Resort Lt. 3–4',
            x: 18, y: 168, w: 604, h: 88,
            accent: '#0f766e',
            wayfinding: 'Koridor Selatan Lt. 2 · Koneksi Basko City Resort (2027)',
            keywords: ['blibli', 'elzatta', 'gabino', 'ob fit', 'naughty', 'minoshe', 'kebab', 'reddog']
          }
        ]
      }
    ]
  },
  'basko-grand-mall': {
    label: 'Denah Interaktif Basko Grand Mall · Terhubung Hotel 45m & BPC Padel',
    facilities: ['Akses Hotel 45m', 'Lift BPC Padel Lt. 4', 'Parkir Gratis Tamu', 'Musholla'],
    floors: [
      {
        code: 'GF',
        title: 'Lantai Dasar (GF)',
        subtitle: 'Koneksi 45m Grand Basko Hotel, Foodmart Fresh & Kafe',
        zones: [
          {
            id: 'bgm-gf-hotel-link',
            label: 'Akses Hotel (45 m)',
            short: "J.CO · Mako · Roti'O",
            x: 18, y: 18, w: 192, h: 106,
            accent: '#b08630',
            wayfinding: 'Pintu Utama Penghubung Grand Basko Hotel (1 Menit Jalan Kaki)',
            keywords: ['jco', 'mako', "roti'o", 'mixue'],
            specialAction: { label: 'Lihat Kamar Grand Basko Hotel', view: 'hospitality', propertyId: 'grand-basko-hotel' }
          },
          {
            id: 'bgm-gf-daily',
            label: 'Foodmart & Beauty',
            short: 'Foodmart · Body Shop',
            x: 224, y: 18, w: 192, h: 106,
            accent: '#15803d',
            wayfinding: 'Atrium Tengah GF · Supermarket & Perawatan Tubuh',
            keywords: ['foodmart', 'the body shop', 'guardian']
          },
          {
            id: 'bgm-gf-lifestyle',
            label: 'Miniso & Gadget',
            short: 'Miniso · Erafone · Executive',
            x: 430, y: 18, w: 192, h: 106,
            accent: '#1d4ed8',
            wayfinding: 'Sayap Utara GF · Akses Jl. Prof. Dr. Hamka',
            keywords: ['miniso', 'erafone', 'the executive', 'wrangler', 'polo ralph']
          },
          {
            id: 'bgm-gf-dining',
            label: 'Koridor Kuliner GF',
            short: 'Solaria · Eat Sosis · Tutupu',
            x: 18, y: 168, w: 604, h: 88,
            accent: '#7e22ce',
            wayfinding: 'Koridor Selatan GF · Bersantap Keluarga',
            keywords: ['solaria', 'eat sosis', 'tutupu']
          }
        ]
      },
      {
        code: '1F',
        title: 'Lantai 1 (1F)',
        subtitle: 'Matahari Department Store, Digimap Apple & Sport Station',
        zones: [
          {
            id: 'bgm-1f-matahari',
            label: 'Matahari Dept. Store',
            short: 'Anchor Fashion Keluarga · Unit 1F-31',
            x: 18, y: 18, w: 294, h: 106,
            accent: '#c8102e',
            wayfinding: 'Sayap Barat Lt. 1 · Akses Eskalator Utama',
            keywords: ['matahari']
          },
          {
            id: 'bgm-1f-tech-sport',
            label: 'Apple, Sport & Home',
            short: 'Digimap · Sport Station · MR.DIY',
            x: 328, y: 18, w: 294, h: 106,
            accent: '#1d4ed8',
            wayfinding: 'Sayap Timur Lt. 1 · Gadget Resmi & Olahraga',
            keywords: ['digimap', 'sport station', 'mr.diy', 'kids station', 'zoom watch']
          },
          {
            id: 'bgm-1f-dining-fashion',
            label: 'Kuliner & Busana Lt. 1',
            short: 'KFC · CFC · Giordano · Zaskia Mecca · Manzone',
            x: 18, y: 168, w: 604, h: 88,
            accent: '#b08630',
            wayfinding: 'Koridor Tengah Lt. 1 · Akses Lift ke Lt. 2 & Padel Lt. 4',
            keywords: ['kfc', 'cfc', 'giordano', 'manzone', 'zaskia mecca', 'boombogie', 'mississippi', 'queensland']
          }
        ]
      },
      {
        code: '2F',
        title: 'Lantai 2 & Akses Lt. 4',
        subtitle: "Timezone, McDonald's & Lift Langsung BPC Padel Full AC",
        zones: [
          {
            id: 'bgm-2f-timezone',
            label: 'Timezone & Fun Station',
            short: 'Arcade Keluarga · Unit 2F-04',
            x: 18, y: 18, w: 294, h: 106,
            accent: '#0047ab',
            wayfinding: 'Sayap Barat Lt. 2 · Arena Bermain Anak & Keluarga',
            keywords: ['timezone', 'fun station']
          },
          {
            id: 'bgm-2f-mcd',
            label: "McDonald's & Lifestyle 2F",
            short: "McDonald's · Wacoal · Stroberi",
            x: 328, y: 18, w: 294, h: 106,
            accent: '#da291c',
            wayfinding: 'Sayap Timur Lt. 2 · Restoran & Galeri',
            keywords: ['mc donald', 'wacoal', 'stroberi', 'sharks', 'wennedys']
          },
          {
            id: 'bgm-2f-padel-lift',
            label: 'Akses Lift → BPC Padel Padang (Lantai 4 Full AC)',
            short: '2 Lapangan Padel Indoor Full AC · Rating 5.0 ★ AYO · Free Gym',
            x: 18, y: 168, w: 604, h: 88,
            accent: '#b08630',
            wayfinding: 'Naik Lift Utama ke Lantai 4 · Langsung ke BPC Padel Club',
            keywords: [],
            specialAction: { label: 'Booking Slot BPC Padel Lt. 4', view: 'padel' }
          }
        ]
      }
    ]
  }
};

export default function MallFloorMap({
  mallId,
  tenants = [],
  onSelectFloorDirectory,
  onNavigateView
}) {
  const blueprint = FLOOR_BLUEPRINTS[mallId] || FLOOR_BLUEPRINTS['basko-city-mall'];
  const [activeFloorCode, setActiveFloorCode] = useState(blueprint.floors[0].code);
  const [selectedZoneId, setSelectedZoneId] = useState(blueprint.floors[0].zones[0].id);

  // Reset cleanly when switching between Basko City Mall & Basko Grand Mall
  useEffect(() => {
    const bp = FLOOR_BLUEPRINTS[mallId] || FLOOR_BLUEPRINTS['basko-city-mall'];
    setActiveFloorCode(bp.floors[0].code);
    setSelectedZoneId(bp.floors[0].zones[0].id);
  }, [mallId]);

  const activeFloor = useMemo(
    () => blueprint.floors.find((f) => f.code === activeFloorCode) || blueprint.floors[0],
    [blueprint, activeFloorCode]
  );

  const activeZone = useMemo(
    () => activeFloor.zones.find((z) => z.id === selectedZoneId) || activeFloor.zones[0],
    [activeFloor, selectedZoneId]
  );

  const zoneTenants = useMemo(() => {
    const mallTenants = tenants.filter((t) => t.mallId === mallId && t.floor === activeFloor.code);
    if (!activeZone?.keywords?.length) return mallTenants.slice(0, 6);
    const matched = mallTenants.filter((t) => {
      const lower = String(t.name || '').toLowerCase();
      return activeZone.keywords.some((kw) => lower.includes(kw));
    });
    return matched.length ? matched : mallTenants.slice(0, 6);
  }, [tenants, mallId, activeFloor.code, activeZone]);

  return (
    <div className="floor-map-shell">
      <div className="floor-map-head">
        <div>
          <span className="section-kicker" style={{ marginBottom: 4 }}>
            <Compass size={12} style={{ display: 'inline', marginRight: 5, verticalAlign: '-1px' }} />
            Interactive Floor Wayfinding
          </span>
          <h3 style={{ margin: 0, fontSize: 21, fontWeight: 800 }}>
            {blueprint.label}
          </h3>
        </div>

        <div className="floor-map-tabs" role="tablist" aria-label="Pilih Lantai Denah Mall">
          {blueprint.floors.map((fl) => (
            <button
              key={fl.code}
              type="button"
              className={`floor-map-tab ${activeFloor.code === fl.code ? 'active' : ''}`}
              onClick={() => {
                setActiveFloorCode(fl.code);
                setSelectedZoneId(fl.zones[0].id);
              }}
            >
              <strong>{fl.code}</strong>
              <span>{fl.code === 'GF' ? 'Dasar' : fl.code === '1F' ? 'Lantai 1' : 'Lantai 2'}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="floor-map-grid">
        {/* Left: Interactive Architectural SVG Blueprint */}
        <div className="floor-map-canvas-wrap">
          <div className="floor-map-canvas-meta">
            <span>
              <strong>{activeFloor.title}</strong> · {activeFloor.subtitle}
            </span>
            <span className="floor-map-hint">Klik zona untuk lihat gerai &amp; link resmi</span>
          </div>

          <svg
            viewBox="0 0 640 276"
            className="floor-map-svg"
            role="img"
            aria-label={`Denah interaktif ${activeFloor.title}`}
          >
            <defs>
              {activeFloor.zones.map((z) => (
                <clipPath key={`clip-${z.id}`} id={`clip-${z.id}`}>
                  <rect x={z.x + 2} y={z.y + 2} width={z.w - 4} height={z.h - 4} rx="11" />
                </clipPath>
              ))}
            </defs>
            {/* Architectural base floor slab */}
            <rect x="4" y="4" width="632" height="268" rx="18" fill="#f8fafc" stroke="#dbe3ef" strokeWidth="1.5" />

            {/* Spacious Main Concourse corridor band (y=124..168) */}
            <line x1="20" y1="146" x2="620" y2="146" stroke="#cbd5e1" strokeWidth="1.8" strokeDasharray="6 5" />
            <rect x="194" y="135" width="252" height="22" rx="11" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
            <text x="320" y="149.5" textAnchor="middle" fill="#64748b" fontSize="9.2" fontWeight="700" letterSpacing="1.6" fontFamily="Inter, system-ui, sans-serif">
              MAIN CONCOURSE · ESKALATOR &amp; LIFT
            </text>

            {activeFloor.zones.map((z) => {
              const isSelected = activeZone?.id === z.id;
              return (
                <g
                  key={z.id}
                  className={`floor-zone-group ${isSelected ? 'selected' : ''}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Zona ${z.label}`}
                  onClick={() => setSelectedZoneId(z.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedZoneId(z.id);
                    }
                  }}
                >
                  <rect
                    x={z.x}
                    y={z.y}
                    width={z.w}
                    height={z.h}
                    rx="13"
                    fill={isSelected ? '#0b111f' : '#ffffff'}
                    stroke={isSelected ? '#d4af5f' : '#cbd5e1'}
                    strokeWidth={isSelected ? '2.5' : '1.4'}
                  />
                  <g clipPath={`url(#clip-${z.id})`}>
                    {/* Accent color bar */}
                    <rect
                      x={z.x + 12}
                      y={z.y + 12}
                      width="28"
                      height="4.5"
                      rx="2.25"
                      fill={isSelected ? '#e8c678' : z.accent}
                    />
                    <text
                      x={z.x + 12}
                      y={z.y + 37}
                      fill={isSelected ? '#ffffff' : '#0f172a'}
                      fontSize="12.5"
                      fontWeight="800"
                      fontFamily="Inter, system-ui, sans-serif"
                    >
                      {z.label}
                    </text>
                    <text
                      x={z.x + 12}
                      y={z.y + 56}
                      fill={isSelected ? '#cbd5e1' : '#64748b'}
                      fontSize="10.2"
                      fontWeight="600"
                      fontFamily="Inter, system-ui, sans-serif"
                    >
                      {z.short}
                    </text>
                    <text
                      x={z.x + z.w - 12}
                      y={z.y + z.h - 12}
                      textAnchor="end"
                      fill={isSelected ? '#e8c678' : '#1d4ed8'}
                      fontSize="9.5"
                      fontWeight="800"
                      fontFamily="Inter, system-ui, sans-serif"
                    >
                      {isSelected ? 'AKTIF ●' : 'LIHAT ZONA →'}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>

          <div className="floor-map-facilities">
            {blueprint.facilities.map((fac) => (
              <span key={fac} className="floor-facility-chip">
                <Navigation size={11} color="var(--gold)" /> {fac}
              </span>
            ))}
          </div>
        </div>

        {/* Right: Selected Zone Tenant Inspector */}
        <div className="floor-zone-panel">
          <div className="floor-zone-panel-head">
            <span className="floor-code" style={{ marginBottom: 4 }}>{activeFloor.code}</span>
            <h4>{activeZone.label}</h4>
            <p className="floor-zone-wayfinding">
              <MapPin size={13} color="var(--brand)" style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{activeZone.wayfinding}</span>
            </p>
          </div>

          {zoneTenants.length > 0 && (
            <div className="floor-zone-tenant-list">
              {zoneTenants.slice(0, 6).map((t) => {
                const brand = getTenantBrandInfo(t.name);
                return (
                  <div key={t.id} className="floor-zone-tenant-row">
                    <div className="floor-zone-tenant-left">
                      <div className="floor-zone-mini-logo">
                        {brand.logoUrl ? (
                          <img src={brand.logoUrl} alt={t.name} loading="lazy" />
                        ) : (
                          <span>{t.name.slice(0, 2).toUpperCase()}</span>
                        )}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <strong className="floor-zone-tname">{t.name}</strong>
                        <span className="floor-zone-tunit">Unit {t.unit}</span>
                      </div>
                    </div>
                    {brand.websiteUrl ? (
                      <a
                        href={brand.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tenant-ext-link"
                        title={`Kunjungi website resmi ${t.name}`}
                      >
                        Web <ExternalLink size={11} />
                      </a>
                    ) : (
                      <span className="floor-zone-tcat">{t.floor}</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="floor-zone-actions">
            {activeZone.specialAction && (
              <button
                type="button"
                className="btn btn-gold btn-sm btn-magnetic"
                style={{ width: '100%' }}
                onClick={() =>
                  onNavigateView?.(activeZone.specialAction.view, {
                    propertyId: activeZone.specialAction.propertyId
                  })
                }
              >
                <Sparkles size={13} /> {activeZone.specialAction.label} <ArrowRight size={13} />
              </button>
            )}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ width: '100%' }}
              onClick={() => onSelectFloorDirectory?.(activeFloor.code)}
            >
              Lihat Semua Gerai Lantai {activeFloor.code} di Direktori <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
