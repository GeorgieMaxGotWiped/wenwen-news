export default function MajsoulSubpageLoading() {
  return (
    <div className="ms-skeleton" aria-busy="true" aria-label="加载中">
      <div className="ms-skeleton-bar is-wide" />
      <div className="ms-skeleton-card" />
      <div className="ms-skeleton-card is-short" />
    </div>
  );
}
