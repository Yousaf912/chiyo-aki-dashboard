export default function ComingSoon({ title }) {
  return (
    <>
      <div className="page-head-text">
        <div className="crumbs">Workflows / {title}</div>
        <h1 className="page-title">{title}</h1>
        <p className="page-sub">This workflow is not built yet. Website data is the first one. We will add this menu next.</p>
      </div>
      <div className="card"><div className="empty-box"><strong>Coming soon</strong><span>Nothing to run here yet.</span></div></div>
    </>
  );
}
