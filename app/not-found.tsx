import Link from "next/link";

function BrandMark() {
  return (
    <span className="not-found-brand-mark" aria-hidden="true">
      <i /><i /><i /><i />
    </span>
  );
}

export default function NotFound() {
  return (
    <main className="not-found-page">
      <div className="not-found-card">
        <Link className="not-found-brand" href="/" aria-label="AI Ops Reporting home">
          <BrandMark />
          <span>AI Ops <small>REPORTING</small></span>
        </Link>

        <div className="not-found-code">404 <span>•</span> PAGE NOT FOUND</div>
        <h1>This page isn’t in the report.</h1>
        <p>
          The link may be out of date, or the address may have been entered incorrectly.
          Head back to your overview or sign in to continue.
        </p>

        <div className="not-found-actions">
          <Link className="not-found-primary-action" href="/">Go to overview</Link>
          <Link className="not-found-secondary-action" href="/login">Sign in</Link>
        </div>
        <div className="not-found-footer">AI Ops Reporting <span>·</span> Clear signals for better decisions.</div>
      </div>
    </main>
  );
}
