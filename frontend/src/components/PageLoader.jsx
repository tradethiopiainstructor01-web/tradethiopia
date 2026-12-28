// Full-page loader shown while a page's code or access check is loading.
// The styles live in index.html (.te-loader), so it costs no JavaScript or
// downloads, and it fades in only after a short delay: quick loads show nothing.
export default function PageLoader({ label }) {
  return (
    <div className="te-loader" role="status" aria-live="polite">
      <div className="te-loader__mark" aria-hidden="true">TE</div>
      <div className="te-loader__name">Trade Ethiopia</div>
      <div className="te-loader__bar" aria-hidden="true"><span /></div>
      <span className="te-loader__sr">{label || 'Loading'}</span>
      {label ? <div className="te-loader__label">{label}</div> : null}
    </div>
  );
}
