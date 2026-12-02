"use client";

import { tileDisplayName } from "@/lib/majsoul-types";

type TileSize = "sm" | "md" | "lg";

const SIZE_MAP: Record<TileSize, { width: number; height: number }> = {
  sm: { width: 32, height: 44 },
  md: { width: 42, height: 58 },
  lg: { width: 50, height: 68 },
};

const MAN_NUMERALS: Record<string, string> = {
  "1": "一",
  "2": "二",
  "3": "三",
  "4": "四",
  "5": "五",
  "0": "五",
  "6": "六",
  "7": "七",
  "8": "八",
  "9": "九",
};

const HONOR_TEXT: Record<string, { char: string; color: string; box?: boolean }> = {
  "1": { char: "東", color: "#1c2728" },
  "2": { char: "南", color: "#1c2728" },
  "3": { char: "西", color: "#1c2728" },
  "4": { char: "北", color: "#1c2728" },
  "5": { char: "", color: "#1c2728", box: true },
  "6": { char: "發", color: "#157a49" },
  "7": { char: "中", color: "#c92b2b" },
};

const PIN_LAYOUTS: Record<string, Array<[number, number, boolean?]>> = {
  "1": [[21, 27, true]],
  "2": [
    [21, 15],
    [21, 39],
  ],
  "3": [
    [13, 13],
    [21, 27, true],
    [29, 41],
  ],
  "4": [
    [14, 15],
    [28, 15],
    [14, 39],
    [28, 39],
  ],
  "5": [
    [13, 13],
    [29, 13],
    [21, 27, true],
    [13, 41],
    [29, 41],
  ],
  "0": [
    [13, 13],
    [29, 13],
    [21, 27, true],
    [13, 41],
    [29, 41],
  ],
  "6": [
    [14, 13],
    [28, 13],
    [14, 27, true],
    [28, 27, true],
    [14, 41, true],
    [28, 41, true],
  ],
  "7": [
    [13, 12],
    [21, 16],
    [29, 20],
    [14, 32, true],
    [28, 32, true],
    [14, 43, true],
    [28, 43, true],
  ],
  "8": [
    [14, 12],
    [28, 12],
    [14, 22],
    [28, 22],
    [14, 32],
    [28, 32],
    [14, 42],
    [28, 42],
  ],
  "9": [
    [12, 13],
    [21, 13],
    [30, 13],
    [12, 27, true],
    [21, 27, true],
    [30, 27, true],
    [12, 41, true],
    [21, 41, true],
    [30, 41, true],
  ],
};

function BambooStick({
  x,
  y,
  h = 11,
  red = false,
}: {
  x: number;
  y: number;
  h?: number;
  red?: boolean;
}) {
  const fill = red ? "#c92b2b" : "#157a49";
  return (
    <g>
      <rect x={x - 2.3} y={y} width={4.6} height={h} rx={2.2} fill={fill} />
      <line x1={x - 2.2} y1={y + h / 2} x2={x + 2.2} y2={y + h / 2} stroke="#faf6ea" strokeWidth={1.1} />
    </g>
  );
}

function TileFaceSvg({ code }: { code: string }) {
  const norm = code.trim().toLowerCase();
  const num = norm[0] ?? "1";
  const suit = norm[1] ?? "z";
  const isRed = num === "0";

  if (suit === "m") {
    const numColor = isRed ? "#c92b2b" : "#1c2728";
    return (
      <g>
        <text
          x={21}
          y={23}
          textAnchor="middle"
          fontSize="16"
          fontWeight="800"
          fill={numColor}
          fontFamily="serif"
        >
          {MAN_NUMERALS[num] ?? num}
        </text>
        <text
          x={21}
          y={43}
          textAnchor="middle"
          fontSize="17"
          fontWeight="800"
          fill="#b82424"
          fontFamily="serif"
        >
          萬
        </text>
      </g>
    );
  }

  if (suit === "p") {
    const dots = PIN_LAYOUTS[num] ?? PIN_LAYOUTS["1"];
    const r = num === "1" ? 11.5 : num === "2" || num === "4" ? 5.2 : 4.2;
    return (
      <g>
        {dots.map(([cx, cy, accent], idx) => {
          const stroke = isRed ? "#c92b2b" : accent ? "#b82424" : "#165066";
          const fill = isRed ? "#d93b3b" : accent ? "#c92b2b" : "#1d6b7c";
          return (
            <g key={idx}>
              <circle cx={cx} cy={cy} r={r} fill={fill} stroke={stroke} strokeWidth={1.2} />
              <circle cx={cx} cy={cy} r={r * 0.45} fill="#faf6ea" />
              <circle cx={cx} cy={cy} r={r * 0.22} fill={stroke} />
            </g>
          );
        })}
      </g>
    );
  }

  if (suit === "s") {
    if (num === "1") {
      return (
        <g>
          <circle cx={21} cy={22} r={8} fill="#157a49" opacity={0.16} />
          <path
            d="M21 12c4.5 2.5 7 6.5 6.5 11.5-.5 4.2-3 7.5-6.5 9.5-3.5-2-6-5.3-6.5-9.5C14 18.5 16.5 14.5 21 12z"
            fill="#157a49"
          />
          <circle cx={21} cy={20} r={2.8} fill="#c92b2b" />
          <path d="M15 35l6-5 6 5" fill="none" stroke="#157a49" strokeWidth={2.2} strokeLinecap="round" />
        </g>
      );
    }
    if (num === "2") {
      return (
        <g>
          <BambooStick x={21} y={10} h={14} />
          <BambooStick x={21} y={29} h={14} />
        </g>
      );
    }
    if (num === "3") {
      return (
        <g>
          <BambooStick x={21} y={10} h={13} />
          <BambooStick x={14} y={28} h={14} />
          <BambooStick x={28} y={28} h={14} />
        </g>
      );
    }
    if (num === "4") {
      return (
        <g>
          <BambooStick x={14} y={10} h={14} />
          <BambooStick x={28} y={10} h={14} />
          <BambooStick x={14} y={29} h={14} />
          <BambooStick x={28} y={29} h={14} />
        </g>
      );
    }
    if (num === "5" || num === "0") {
      return (
        <g>
          <BambooStick x={13} y={10} h={13} red={isRed} />
          <BambooStick x={29} y={10} h={13} red={isRed} />
          <BambooStick x={21} y={20} h={13} red />
          <BambooStick x={13} y={30} h={13} red={isRed} />
          <BambooStick x={29} y={30} h={13} red={isRed} />
        </g>
      );
    }
    if (num === "6") {
      return (
        <g>
          {[13, 21, 29].map((x) => (
            <BambooStick key={`t-${x}`} x={x} y={10} h={14} />
          ))}
          {[13, 21, 29].map((x) => (
            <BambooStick key={`b-${x}`} x={x} y={29} h={14} />
          ))}
        </g>
      );
    }
    if (num === "7") {
      return (
        <g>
          <BambooStick x={21} y={8} h={10} red />
          {[13, 21, 29].map((x) => (
            <BambooStick key={`m-${x}`} x={x} y={21} h={10} />
          ))}
          {[13, 21, 29].map((x) => (
            <BambooStick key={`b-${x}`} x={x} y={34} h={10} />
          ))}
        </g>
      );
    }
    if (num === "8") {
      return (
        <g>
          <BambooStick x={13} y={9} h={13} />
          <BambooStick x={21} y={12} h={10} />
          <BambooStick x={29} y={9} h={13} />
          <BambooStick x={13} y={31} h={13} />
          <BambooStick x={21} y={31} h={10} />
          <BambooStick x={29} y={31} h={13} />
          <path d="M13 24l8-4 8 4M13 29l8 4 8-4" fill="none" stroke="#157a49" strokeWidth={1.8} />
        </g>
      );
    }
    // 9s
    return (
      <g>
        {[13, 21, 29].map((x, idx) => (
          <BambooStick key={`t-${x}`} x={x} y={9} h={10} red={idx === 1} />
        ))}
        {[13, 21, 29].map((x, idx) => (
          <BambooStick key={`m-${x}`} x={x} y={21} h={10} red={idx === 1} />
        ))}
        {[13, 21, 29].map((x, idx) => (
          <BambooStick key={`b-${x}`} x={x} y={33} h={10} red={idx === 1} />
        ))}
      </g>
    );
  }

  // 字牌 1z-7z
  const honor = HONOR_TEXT[num] ?? HONOR_TEXT["1"];
  if (honor.box) {
    return (
      <rect
        x={10}
        y={10}
        width={22}
        height={32}
        rx={3}
        fill="none"
        stroke="#4f6d73"
        strokeWidth={2.2}
      />
    );
  }
  return (
    <text
      x={21}
      y={35}
      textAnchor="middle"
      fontSize="24"
      fontWeight="800"
      fill={honor.color}
      fontFamily="serif"
    >
      {honor.char}
    </text>
  );
}

export default function MahjongTile({
  code,
  size = "md",
  selected = false,
  recommended = false,
  onClick,
  disabled = false,
}: {
  code: string;
  size?: TileSize;
  selected?: boolean;
  recommended?: boolean;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const { width, height } = SIZE_MAP[size];
  const label = tileDisplayName(code);
  const isRed = code.trim().startsWith("0");

  const svg = (
    <svg
      viewBox="0 0 42 58"
      width={width}
      height={height}
      className="mj-tile-svg"
      aria-hidden="true"
    >
      {/* 翡翠牌背底座 */}
      <rect x={1} y={4} width={40} height={53} rx={6} fill="#14634f" />
      {/* 象牙白牌面 */}
      <rect
        x={1}
        y={1}
        width={40}
        height={50}
        rx={6}
        fill="#faf6ea"
        stroke={isRed ? "#d95b5b" : "#d9d2be"}
        strokeWidth={1.2}
      />
      {/* 牌面微光 */}
      <rect x={3} y={3} width={36} height={46} rx={4.5} fill="none" stroke="#ffffff" strokeOpacity={0.7} />
      <TileFaceSvg code={code} />
      {isRed ? <circle cx={34} cy={8} r={2.3} fill="#d93b3b" /> : null}
    </svg>
  );

  const classes = [
    "mj-tile",
    `mj-tile-${size}`,
    onClick ? "mj-tile-btn" : "",
    selected ? "is-selected" : "",
    recommended ? "is-recommended" : "",
  ]
    .filter(Boolean)
    .join(" ");

  if (onClick) {
    return (
      <button
        type="button"
        className={classes}
        onClick={onClick}
        disabled={disabled}
        title={`切 ${label}`}
        aria-label={`切 ${label}`}
        aria-pressed={selected}
      >
        {svg}
      </button>
    );
  }

  return (
    <span className={classes} title={label} aria-label={label}>
      {svg}
    </span>
  );
}
