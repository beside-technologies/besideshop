import React from 'react';

export type GoodsArtId =
  | 'heavy-machine'
  | 'plastic-moulder'
  | 'footwear-press'
  | 'concrete-mixer'
  | 'power-drill'
  | 'building-fixture'
  | 'smartphone'
  | 'earbuds'
  | 'power-bank'
  | 'speaker'
  | 'brake-disc'
  | 'engine-part'
  | 'headlamp'
  | 'solar-panel'
  | 'inverter'
  | 'battery-pack'
  | 'cookware'
  | 'storage-bin'
  | 'home-appliance'
  | 't-shirt'
  | 'tote-bag'
  | 'sneaker'
  | 'mug'
  | 'hotel-tray'
  | 'cosmetic-jar'
  | 'food-pouch'
  | 'custom-box'
  | 'coffee-cup'
  | 'takeout-box'
  | 'kraft-bag'
  | 'id-card'
  | 'notebook'
  | 'pen';

interface GoodsIllustrationProps {
  id: GoodsArtId;
  className?: string;
  showShadow?: boolean;
  floatDelay?: string;
}

export const GoodsIllustration: React.FC<GoodsIllustrationProps> = ({
  id,
  className = 'w-full h-36',
  showShadow = true,
  floatDelay = '0s',
}) => {
  const delayStyle = { '--d': floatDelay } as React.CSSProperties;

  const renderArtwork = () => {
    switch (id) {
      case 'heavy-machine':
        return (
          <>
            <rect className="bs-o" x="18" y="42" width="84" height="72" rx="8" />
            <rect className="bs-f" x="14" y="114" width="92" height="14" rx="4" />
            <circle className="bs-k" cx="44" cy="76" r="16" />
            <circle className="bs-o" cx="44" cy="76" r="6" />
            <circle className="bs-k" cx="78" cy="70" r="11" />
            <path className="bs-o" d="M28 54h64M68 94h22" />
            <rect className="bs-f" x="34" y="26" width="52" height="16" rx="4" />
          </>
        );
      case 'plastic-moulder':
        return (
          <>
            <path className="bs-k" d="M36 22h48l-12 24H48z" />
            <rect className="bs-o" x="22" y="46" width="76" height="66" rx="8" />
            <rect className="bs-k" x="34" y="60" width="52" height="32" rx="4" />
            <path className="bs-o" d="M60 60v32M34 76h52" />
            <rect className="bs-f" x="18" y="112" width="84" height="16" rx="4" />
          </>
        );
      case 'footwear-press':
        return (
          <>
            <rect className="bs-o" x="24" y="26" width="72" height="16" rx="4" />
            <path className="bs-o" d="M36 42v68M84 42v68" />
            <rect className="bs-f" x="48" y="42" width="24" height="22" rx="3" />
            <rect className="bs-k" x="30" y="64" width="60" height="14" rx="4" />
            <path className="bs-o" d="M38 98c10-8 34-8 44 0v12H38z" />
            <rect className="bs-f" x="20" y="110" width="80" height="18" rx="4" />
          </>
        );
      case 'concrete-mixer':
        return (
          <>
            <path className="bs-k" d="M28 52l38-22 26 20-12 42H34z" />
            <path className="bs-o" d="M28 52l38-22 26 20-12 42H34z" />
            <path className="bs-o" d="M24 92h72M34 92v22M78 92v22" />
            <circle className="bs-f" cx="38" cy="116" r="12" />
            <circle className="bs-f" cx="80" cy="116" r="12" />
            <path className="bs-o" d="M46 58l24 14" />
          </>
        );
      case 'power-drill':
        return (
          <>
            <path className="bs-k" d="M32 40h54a10 10 0 0 1 10 10v16a10 10 0 0 1-10 10H32z" />
            <path className="bs-o" d="M32 40h54a10 10 0 0 1 10 10v16a10 10 0 0 1-10 10H32z" />
            <path className="bs-f" d="M16 52h16v12H16z" />
            <path className="bs-o" d="M16 58H8" />
            <path className="bs-o" d="M56 76l-8 42h24l8-42" />
            <rect className="bs-f" x="42" y="114" width="38" height="14" rx="4" />
          </>
        );
      case 'building-fixture':
        return (
          <>
            <path className="bs-o" d="M36 122V56a24 24 0 0 1 48 0v14" />
            <path className="bs-k" d="M72 70h24v12H72z" />
            <rect className="bs-f" x="24" y="114" width="72" height="14" rx="4" />
            <path className="bs-o" d="M22 68h28" />
            <circle className="bs-k" cx="36" cy="68" r="8" />
          </>
        );
      case 'smartphone':
        return (
          <>
            <rect className="bs-o" x="32" y="20" width="56" height="110" rx="12" />
            <rect className="bs-k" x="40" y="34" width="40" height="72" rx="4" />
            <circle className="bs-f" cx="60" cy="118" r="4" />
            <path className="bs-o" d="M52 27h16" />
          </>
        );
      case 'brake-disc':
        return (
          <>
            <circle className="bs-k" cx="60" cy="76" r="44" />
            <circle className="bs-o" cx="60" cy="76" r="44" />
            <circle className="bs-o" cx="60" cy="76" r="18" />
            <circle className="bs-f" cx="60" cy="76" r="7" />
            <path className="bs-f" d="M84 36a46 46 0 0 1 18 46l-16-4a30 30 0 0 0-12-28z" />
            <circle className="bs-o" cx="44" cy="58" r="3" />
            <circle className="bs-o" cx="44" cy="94" r="3" />
            <circle className="bs-o" cx="76" cy="94" r="3" />
          </>
        );
      case 'engine-part':
        return (
          <>
            <rect className="bs-k" x="34" y="32" width="52" height="54" rx="8" />
            <rect className="bs-o" x="34" y="32" width="52" height="54" rx="8" />
            <path className="bs-o" d="M34 46h52M34 58h52" />
            <path className="bs-f" d="M52 86h16v28H52z" />
            <circle className="bs-k" cx="60" cy="118" r="12" />
            <circle className="bs-o" cx="60" cy="118" r="12" />
          </>
        );
      case 'headlamp':
        return (
          <>
            <path className="bs-k" d="M22 52c22-14 54-14 76 0l-8 56H30z" />
            <path className="bs-o" d="M22 52c22-14 54-14 76 0l-8 56H30z" />
            <circle className="bs-o" cx="48" cy="78" r="14" />
            <circle className="bs-f" cx="48" cy="78" r="5" />
            <circle className="bs-o" cx="76" cy="78" r="10" />
            <path className="bs-o" d="M34 108h52" />
          </>
        );
      case 'solar-panel':
        return (
          <>
            <path className="bs-k" d="M26 32h68l10 64H16z" />
            <path className="bs-o" d="M26 32h68l10 64H16z" />
            <path className="bs-o" d="M48 32l-4 64M72 32l4 64M21 64h78" />
            <path className="bs-f" d="M54 96h12v24H54z" />
            <path className="bs-o" d="M36 122h48" />
          </>
        );
      case 'inverter':
        return (
          <>
            <rect className="bs-o" x="26" y="26" width="68" height="98" rx="10" />
            <rect className="bs-k" x="38" y="40" width="44" height="24" rx="4" />
            <path className="bs-f" d="M62 76L50 94h10l-3 16 14-20H60z" />
            <path className="bs-o" d="M44 124v8M76 124v8" />
          </>
        );
      case 'battery-pack':
        return (
          <>
            <rect className="bs-f" x="36" y="24" width="14" height="10" rx="2" />
            <rect className="bs-f" x="70" y="24" width="14" height="10" rx="2" />
            <rect className="bs-o" x="24" y="34" width="72" height="92" rx="10" />
            <rect className="bs-k" x="36" y="50" width="48" height="18" rx="4" />
            <rect className="bs-k" x="36" y="76" width="48" height="18" rx="4" />
            <path className="bs-o" d="M42 108h14M68 108h10M73 103v10" />
          </>
        );
      case 'cookware':
        return (
          <>
            <path className="bs-o" d="M48 40a12 12 0 0 1 24 0" />
            <path className="bs-f" d="M26 42h68v12H26z" />
            <path className="bs-o" d="M30 54h60v58a14 14 0 0 1-14 14H44a14 14 0 0 1-14-14z" />
            <path className="bs-k" d="M30 74h60v26H30z" />
            <path className="bs-o" d="M16 66h14M90 66h14" />
          </>
        );
      case 'storage-bin':
        return (
          <>
            <rect className="bs-f" x="24" y="32" width="72" height="12" rx="4" />
            <rect className="bs-o" x="28" y="44" width="64" height="36" rx="6" />
            <rect className="bs-k" x="46" y="56" width="28" height="10" rx="4" />
            <rect className="bs-f" x="20" y="80" width="80" height="12" rx="4" />
            <rect className="bs-o" x="24" y="92" width="72" height="36" rx="6" />
            <rect className="bs-k" x="46" y="104" width="28" height="10" rx="4" />
          </>
        );
      case 'home-appliance':
        return (
          <>
            <path className="bs-o" d="M34 32h52l-8 56H42z" />
            <path className="bs-k" d="M39 54h42l-4 34H43z" />
            <path className="bs-o" d="M84 42h10a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8h-12" />
            <rect className="bs-f" x="32" y="88" width="56" height="38" rx="8" />
            <circle className="bs-k" cx="60" cy="107" r="7" />
          </>
        );
      case 'hotel-tray':
        return (
          <>
            <circle className="bs-f" cx="60" cy="46" r="7" />
            <path className="bs-k" d="M22 92a38 38 0 0 1 76 0z" />
            <path className="bs-o" d="M22 92a38 38 0 0 1 76 0z" />
            <rect className="bs-f" x="14" y="92" width="92" height="12" rx="6" />
            <path className="bs-o" d="M34 104v18M86 104v18M26 122h68" />
          </>
        );
      case 'cosmetic-jar':
        return (
          <>
            <path className="bs-f" d="M30 52h60v14H30z" />
            <path className="bs-o" d="M26 66h68v54a12 12 0 0 1-12 12H38a12 12 0 0 1-12-12z" />
            <path className="bs-k" d="M26 84h68v26H26z" />
          </>
        );
      case 'food-pouch':
        return (
          <>
            <path className="bs-o" d="M32 24h56l8 100a8 8 0 0 1-8 8H32a8 8 0 0 1-8-8z" />
            <path className="bs-o" d="M32 40h56" />
            <path className="bs-k" d="M42 68h36v36H42z" />
          </>
        );
      case 'custom-box':
        return (
          <>
            <path className="bs-o" d="M22 54l38-20 38 20v54l-38 22-38-22z" />
            <path className="bs-o" d="M22 54l38 20 38-20M60 74v56" />
            <path className="bs-k" d="M38 45.6l38 20v18l-10 5v-18l-38-20z" />
          </>
        );
      case 'coffee-cup':
        return (
          <>
            <path className="bs-f" d="M28 42h64l-4-12H32z" />
            <path className="bs-o" d="M24 42h72v10H24z" />
            <path className="bs-o" d="M32 52h56l-7 76a6 6 0 0 1-6 4H45a6 6 0 0 1-6-4z" />
            <path className="bs-k" d="M35 76h50l-3 28H38z" />
          </>
        );
      case 'takeout-box':
        return (
          <>
            <path className="bs-o" d="M24 64l36-20 36 20-8 60a8 8 0 0 1-8 8H40a8 8 0 0 1-8-8z" />
            <path className="bs-o" d="M24 64h72" />
            <path className="bs-o" d="M46 44V32a14 14 0 0 1 28 0v12" />
            <path className="bs-k" d="M36 82h48v24H36z" />
          </>
        );
      case 'kraft-bag':
        return (
          <>
            <path className="bs-o" d="M28 52h64v76a4 4 0 0 1-4 4H32a4 4 0 0 1-4-4z" />
            <path className="bs-o" d="M44 52V38a16 16 0 0 1 32 0v14" />
            <path className="bs-k" d="M40 74h40v34H40z" />
            <path className="bs-o" d="M48 91h24" />
          </>
        );
      case 'earbuds':
        return (
          <>
            <path className="bs-o" d="M24 70h72v38a22 22 0 0 1-22 22H46a22 22 0 0 1-22-22z" />
            <path className="bs-o" d="M24 84h72" />
            <path
              className="bs-o"
              d="M36 28a13 13 0 0 1 13 13v21H39V54a13 13 0 0 1-3-26zM84 28a13 13 0 0 0-13 13v21h10V54a13 13 0 0 0 3-26z"
            />
            <circle className="bs-f" cx="60" cy="104" r="5" />
          </>
        );
      case 'power-bank':
        return (
          <>
            <rect className="bs-o" x="34" y="26" width="52" height="106" rx="12" />
            <path className="bs-o" d="M50 38h20" />
            <path className="bs-k" d="M64 62L48 86h12l-4 22 18-28H61z" />
          </>
        );
      case 'speaker':
        return (
          <>
            <rect className="bs-o" x="32" y="24" width="56" height="108" rx="16" />
            <circle className="bs-o" cx="60" cy="96" r="20" />
            <circle className="bs-k" cx="60" cy="96" r="8" />
            <circle className="bs-o" cx="60" cy="52" r="9" />
          </>
        );
      case 't-shirt':
        return (
          <>
            <path
              className="bs-o"
              d="M42 32l-26 18 12 22 10-6v64h44V66l10 6 12-22-26-18c-4 14-32 14-36 0z"
            />
            <circle className="bs-k" cx="60" cy="86" r="11" />
          </>
        );
      case 'tote-bag':
        return (
          <>
            <path className="bs-o" d="M26 58h68l6 74H20z" />
            <path className="bs-o" d="M42 74V48a18 18 0 0 1 36 0v26" />
            <path className="bs-k" d="M46 94h28v18H46z" />
          </>
        );
      case 'sneaker':
        return (
          <>
            <path
              className="bs-o"
              d="M18 100V72l16-14c6 12 18 14 28 4l12 18c16 4 28 10 28 20v12H18z"
            />
            <path className="bs-k" d="M18 102h84v12H18z" />
            <path className="bs-o" d="M56 72l10 6M64 80l10 6" />
          </>
        );
      case 'mug':
        return (
          <>
            <path className="bs-o" d="M26 54h54v64a14 14 0 0 1-14 14H40a14 14 0 0 1-14-14z" />
            <path className="bs-o" d="M80 70h6a18 18 0 0 1 0 36h-6" />
            <path className="bs-k" d="M26 78h54v22H26z" />
          </>
        );
      case 'id-card':
        return (
          <>
            <path className="bs-o" d="M48 20l12 24 12-24" />
            <rect className="bs-o" x="28" y="44" width="64" height="88" rx="8" />
            <circle className="bs-k" cx="60" cy="76" r="13" />
            <path className="bs-o" d="M44 104h32M50 118h20" />
          </>
        );
      case 'notebook':
        return (
          <>
            <rect className="bs-o" x="28" y="28" width="64" height="104" rx="8" />
            <path className="bs-o" d="M42 28v104" />
            <path className="bs-k" d="M52 50h28v20H52z" />
          </>
        );
      case 'pen':
        return (
          <>
            <path className="bs-o" d="M52 28h16v82l-8 22-8-22z" />
            <path className="bs-o" d="M52 46h16M68 34h8v36" />
            <path className="bs-k" d="M52 80h16v18H52z" />
          </>
        );
    }
  };

  return (
    <svg viewBox="0 0 120 140" className={className} aria-hidden="true">
      {showShadow && <ellipse className="bs-sh" cx="60" cy="134" rx="38" ry="4" />}
      <g className="bs-anim-float" style={delayStyle}>
        {renderArtwork()}
      </g>
    </svg>
  );
};

export type StepSceneId = 'request' | 'quote' | 'payment' | 'checks' | 'shipping' | 'delivery';

export const HowItWorksScene: React.FC<{ scene: StepSceneId }> = ({ scene }) => {
  return (
    <svg
      key={scene}
      viewBox="0 0 400 240"
      className="w-full h-56 sm:h-64 md:h-72 bs-anim-fade"
      aria-hidden="true"
    >
      {scene === 'request' && (
        <g>
          <rect className="bs-c" x="130" y="10" width="140" height="220" rx="20" />
          <rect
            className="bs-l bs-anim-rise"
            style={{ '--d': '0.0s' } as React.CSSProperties}
            x="148"
            y="45"
            width="104"
            height="14"
            rx="7"
          />
          <rect
            className="bs-l bs-anim-rise"
            style={{ '--d': '0.35s' } as React.CSSProperties}
            x="148"
            y="77"
            width="90"
            height="14"
            rx="7"
          />
          <rect
            className="bs-l bs-anim-rise"
            style={{ '--d': '0.7s' } as React.CSSProperties}
            x="148"
            y="109"
            width="76"
            height="14"
            rx="7"
          />
          <rect
            className="bs-b bs-anim-rise"
            style={{ '--d': '1.1s' } as React.CSSProperties}
            x="148"
            y="170"
            width="104"
            height="34"
            rx="10"
          />
          <path className="bs-w bs-anim-draw" pathLength={100} d="M188 187l8 8 16-16" />
        </g>
      )}

      {scene === 'quote' && (
        <g>
          <g className="bs-anim-rise" style={{ '--d': '0s' } as React.CSSProperties}>
            <rect className="bs-c" x="70" y="24" width="260" height="40" rx="10" />
            <text className="bs-t" x="88" y="49">
              Product cost
            </text>
            <circle className="bs-a" cx="308" cy="44" r="6" />
          </g>
          <g className="bs-anim-rise" style={{ '--d': '0.35s' } as React.CSSProperties}>
            <rect className="bs-c" x="70" y="74" width="260" height="40" rx="10" />
            <text className="bs-t" x="88" y="99">
              Service fee
            </text>
            <circle className="bs-a" cx="308" cy="94" r="6" />
          </g>
          <g className="bs-anim-rise" style={{ '--d': '0.7s' } as React.CSSProperties}>
            <rect className="bs-c" x="70" y="124" width="260" height="40" rx="10" />
            <text className="bs-t" x="88" y="149">
              Freight (air or sea)
            </text>
            <circle className="bs-a" cx="308" cy="144" r="6" />
          </g>
          <g className="bs-anim-rise" style={{ '--d': '1.05s' } as React.CSSProperties}>
            <rect className="bs-c" x="70" y="174" width="260" height="40" rx="10" />
            <text className="bs-t" x="88" y="199">
              Duty and clearing
            </text>
            <circle className="bs-a" cx="308" cy="194" r="6" />
          </g>
        </g>
      )}

      {scene === 'payment' && (
        <g>
          <g className="bs-anim-rise">
            <rect className="bs-b" x="90" y="50" width="220" height="132" rx="14" />
            <rect className="bs-a" x="90" y="78" width="220" height="22" />
            <rect fill="#FFFFFF" opacity="0.25" x="110" y="120" width="90" height="10" rx="5" />
            <rect fill="#FFFFFF" opacity="0.2" x="110" y="140" width="60" height="10" rx="5" />
          </g>
          <circle
            className="bs-b"
            cx="300"
            cy="176"
            r="34"
            style={{ stroke: 'var(--surface-soft)', strokeWidth: 5 }}
          />
          <path className="bs-w bs-anim-draw" pathLength={100} d="M285 176l11 11 20-21" />
        </g>
      )}

      {scene === 'checks' && (
        <g>
          <rect className="bs-l" x="30" y="172" width="340" height="16" rx="8" />
          <g className="bs-anim-slide">
            <g className="bs-anim-rise" style={{ '--d': '0s' } as React.CSSProperties}>
              <rect className="bs-b" x="30" y="122" width="60" height="50" rx="6" />
              <rect className="bs-a" x="54" y="122" width="12" height="18" />
            </g>
            <g className="bs-anim-rise" style={{ '--d': '0.15s' } as React.CSSProperties}>
              <rect className="bs-b" x="140" y="122" width="60" height="50" rx="6" />
              <rect className="bs-a" x="164" y="122" width="12" height="18" />
            </g>
          </g>
          <g className="bs-anim-rise" style={{ '--d': '0.35s' } as React.CSSProperties}>
            <circle
              cx="300"
              cy="70"
              r="34"
              style={{ fill: 'none', stroke: 'var(--accent)', strokeWidth: 8 }}
            />
            <path
              d="M324 94l28 28"
              style={{ stroke: 'var(--accent)', strokeWidth: 10, strokeLinecap: 'round' }}
            />
          </g>
        </g>
      )}

      {scene === 'shipping' && (
        <g>
          <path className="bs-r" d="M40 170Q200 24 360 170" />
          <circle className="bs-a" cx="40" cy="170" r="10" />
          <circle className="bs-a" cx="360" cy="170" r="10" />
          <g className="bs-anim-move">
            <g className="bs-anim-rise" style={{ '--d': '0s' } as React.CSSProperties}>
              <rect className="bs-b" x="30" y="72" width="60" height="50" rx="6" />
              <rect className="bs-a" x="54" y="72" width="12" height="18" />
            </g>
          </g>
          <text className="bs-t" x="18" y="214">
            Supplier
          </text>
          <text className="bs-t" x="352" y="214" textAnchor="middle">
            Nigeria
          </text>
        </g>
      )}

      {scene === 'delivery' && (
        <g>
          <path className="bs-b bs-anim-rise" d="M120 110L200 50l80 60v100H120z" />
          <rect x="178" y="145" width="44" height="65" rx="4" style={{ fill: 'var(--surface-soft)' }} />
          <g className="bs-anim-rise" style={{ '--d': '0.45s' } as React.CSSProperties}>
            <rect className="bs-b" x="40" y="160" width="60" height="50" rx="6" />
            <rect className="bs-a" x="64" y="160" width="12" height="18" />
          </g>
          <circle className="bs-b" cx="290" cy="70" r="30" />
          <path className="bs-w bs-anim-draw" pathLength={100} d="M276 70l10 10 18-19" />
        </g>
      )}
    </svg>
  );
};

export type AudienceSceneId = 'industrial' | 'dealers' | 'retail' | 'corporate';

export const AudienceScene: React.FC<{ scene: AudienceSceneId }> = ({ scene }) => {
  return (
    <svg
      key={scene}
      viewBox="0 0 360 180"
      className="w-full h-40 sm:h-44 bs-anim-fade"
      aria-hidden="true"
    >
      <line
        x1="24"
        y1="156"
        x2="336"
        y2="156"
        style={{ stroke: 'var(--border-strong)', strokeWidth: 2, strokeLinecap: 'round' }}
      />

      {scene === 'industrial' && (
        <g>
          <g transform="translate(20 24) scale(0.92)">
            <g className="bs-anim-rise" style={{ '--d': '0s' } as React.CSSProperties}>
              <rect className="bs-o" x="18" y="42" width="84" height="72" rx="8" />
              <rect className="bs-f" x="14" y="114" width="92" height="14" rx="4" />
              <circle className="bs-k" cx="44" cy="76" r="16" />
              <circle className="bs-k" cx="78" cy="70" r="11" />
            </g>
          </g>
          <g transform="translate(124 24) scale(0.92)">
            <g className="bs-anim-rise" style={{ '--d': '0.12s' } as React.CSSProperties}>
              <path className="bs-k" d="M28 52l38-22 26 20-12 42H34z" />
              <path className="bs-o" d="M28 52l38-22 26 20-12 42H34zM24 92h72" />
              <circle className="bs-f" cx="38" cy="116" r="12" />
              <circle className="bs-f" cx="80" cy="116" r="12" />
            </g>
          </g>
          <g transform="translate(228 24) scale(0.92)">
            <g className="bs-anim-rise" style={{ '--d': '0.24s' } as React.CSSProperties}>
              <path className="bs-k" d="M36 22h48l-12 24H48z" />
              <rect className="bs-o" x="22" y="46" width="76" height="66" rx="8" />
              <rect className="bs-f" x="18" y="112" width="84" height="16" rx="4" />
            </g>
          </g>
        </g>
      )}

      {scene === 'dealers' && (
        <g>
          <g transform="translate(24 22) scale(0.92)">
            <g className="bs-anim-rise" style={{ '--d': '0s' } as React.CSSProperties}>
              <circle className="bs-k" cx="60" cy="76" r="42" />
              <circle className="bs-o" cx="60" cy="76" r="42" />
              <circle className="bs-o" cx="60" cy="76" r="16" />
              <circle className="bs-f" cx="60" cy="76" r="6" />
            </g>
          </g>
          <g transform="translate(126 22) scale(0.92)">
            <g className="bs-anim-rise" style={{ '--d': '0.12s' } as React.CSSProperties}>
              <rect className="bs-o" x="32" y="20" width="56" height="110" rx="12" />
              <rect className="bs-k" x="40" y="34" width="40" height="72" rx="4" />
              <circle className="bs-f" cx="60" cy="118" r="4" />
            </g>
          </g>
          <g transform="translate(226 24) scale(0.92)">
            <g className="bs-anim-rise" style={{ '--d': '0.24s' } as React.CSSProperties}>
              <path className="bs-k" d="M26 32h68l10 64H16z" />
              <path className="bs-o" d="M26 32h68l10 64H16zM48 32l-4 64M72 32l4 64M21 64h78" />
              <path className="bs-f" d="M54 96h12v24H54z" />
            </g>
          </g>
        </g>
      )}

      {scene === 'retail' && (
        <g>
          <g transform="translate(22 24) scale(0.92)">
            <g className="bs-anim-rise" style={{ '--d': '0s' } as React.CSSProperties}>
              <path className="bs-f" d="M26 42h68v12H26z" />
              <path className="bs-o" d="M30 54h60v58a14 14 0 0 1-14 14H44a14 14 0 0 1-14-14z" />
              <path className="bs-k" d="M30 74h60v26H30z" />
            </g>
          </g>
          <g transform="translate(124 22) scale(0.92)">
            <g className="bs-anim-rise" style={{ '--d': '0.12s' } as React.CSSProperties}>
              <path
                className="bs-o"
                d="M42 32l-26 18 12 22 10-6v64h44V66l10 6 12-22-26-18c-4 14-32 14-36 0z"
              />
              <circle className="bs-k" cx="60" cy="86" r="11" />
            </g>
          </g>
          <g transform="translate(226 24) scale(0.92)">
            <g className="bs-anim-rise" style={{ '--d': '0.24s' } as React.CSSProperties}>
              <circle className="bs-f" cx="60" cy="46" r="7" />
              <path className="bs-k" d="M22 92a38 38 0 0 1 76 0z" />
              <path className="bs-o" d="M22 92a38 38 0 0 1 76 0z" />
              <rect className="bs-f" x="14" y="92" width="92" height="12" rx="6" />
            </g>
          </g>
        </g>
      )}

      {scene === 'corporate' && (
        <g>
          <g transform="translate(36 26) scale(0.92)">
            <g className="bs-anim-rise" style={{ '--d': '0s' } as React.CSSProperties}>
              <rect className="bs-o" x="30" y="18" width="60" height="108" rx="12" />
              <path className="bs-k" d="M42 42h36v14H42z" />
              <path className="bs-o" d="M42 70h30M42 84h22" />
              <rect className="bs-f" x="42" y="98" width="36" height="14" rx="4" />
            </g>
          </g>
          <path className="bs-r" d="M148 94Q188 52 228 94" />
          <g transform="translate(220 26) scale(0.92)">
            <g className="bs-anim-rise" style={{ '--d': '0.2s' } as React.CSSProperties}>
              <path className="bs-o" d="M22 54l38-20 38 20v54l-38 22-38-22z" />
              <path className="bs-o" d="M22 54l38 20 38-20M60 74v56" />
              <path className="bs-k" d="M38 45.6l38 20v18l-10 5v-18l-38-20z" />
            </g>
          </g>
        </g>
      )}
    </svg>
  );
};
