"use client";

import { isValidTileCode, tileDisplayName } from "@/lib/majsoul-types";

type TileSize = "sm" | "md" | "lg";

// 雀魂官方牌面贴图原生比例为 80 x 129
const SIZE_MAP: Record<TileSize, { width: number; height: number }> = {
  sm: { width: 34, height: 55 },
  md: { width: 44, height: 71 },
  lg: { width: 52, height: 84 },
};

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
  const norm = code.trim().toLowerCase();
  const safeCode = isValidTileCode(norm) ? norm : "1z";
  const label = tileDisplayName(safeCode);

  const img = (
    <img
      src={`/media/tiles/${safeCode}.webp`}
      alt={label}
      width={width}
      height={height}
      className="mj-tile-img"
      draggable={false}
    />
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
        {img}
      </button>
    );
  }

  return (
    <span className={classes} title={label} aria-label={label}>
      {img}
    </span>
  );
}
