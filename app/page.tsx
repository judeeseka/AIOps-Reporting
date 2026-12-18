import { Suspense } from "react";
import { ReportingPeriodControl } from "@/features/reporting/components/reporting-period-control";
import { signOutAction } from "@/features/auth/server/actions";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { redirect } from "next/navigation";

const navItems = [{ label: "Overview", icon: "grid", active: true }];

function BrandMark() {
  return (
    <div className="brand-mark" aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

function GridIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="5" height="5" rx="1.2" />
      <rect x="12" y="3" width="5" height="5" rx="1.2" />
      <rect x="3" y="12" width="5" height="5" rx="1.2" />
      <rect x="12" y="12" width="5" height="5" rx="1.2" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3 5h14M3 10h14M3 15h14" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="m4 6 4 4 4-4" />
    </svg>
  );
}

function SidebarContent({ email }: { email: string }) {
  return (
    <>
      <a className="brand" href="#overview" aria-label="AI Ops Reporting home">
        <BrandMark />
        <span className="brand-copy">
          <span className="brand-name">AI Ops</span>
          <span className="brand-caption">OPERATIONS</span>
        </span>
      </a>

      <div className="workspace-switcher" aria-label="Current workspace">
        <span className="workspace-avatar">O</span>
        <span className="workspace-copy">
          <span className="workspace-label">Workspace</span>
          <span className="workspace-name">Organization</span>
        </span>
        <span className="workspace-chevron">
          <ChevronIcon />
        </span>
      </div>

      <div className="nav-heading">WORKSPACE</div>
      <nav aria-label="Main navigation" className="primary-nav">
        {navItems.map((item) => (
          <a
            className={`nav-link${item.active ? " is-active" : ""}`}
            href="#overview"
            aria-current={item.active ? "page" : undefined}
            key={item.label}
          >
            <GridIcon />
            <span>{item.label}</span>
          </a>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <div className="sidebar-note">
          <span className="note-icon" aria-hidden="true">
            ✳
          </span>
          <p>Clear signals for better decisions.</p>
        </div>
        <div className="profile-button">
          <span className="profile-avatar">
            {email.slice(0, 2).toUpperCase()}
          </span>
          <span className="profile-copy">
            <span className="profile-name">{email}</span>
            <span className="profile-role">Signed-in member</span>
          </span>
          <form action={signOutAction} className="sign-out-form">
            <button type="submit" aria-label="Sign out">
              ↪
            </button>
          </form>
        </div>
      </div>
    </>
  );
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="auth-loading" role="status">
          Loading operations workspace…
        </div>
      }
    >
      <AuthenticatedHome />
    </Suspense>
  );
}

async function AuthenticatedHome() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  const email = user.email ?? "Signed-in member";

  return (
    <div className="app-shell" id="overview">
      <aside className="sidebar">
        <SidebarContent email={email} />
      </aside>

      <details className="mobile-navigation">
        <summary aria-label="Open navigation">
          <MenuIcon />
          <span>Menu</span>
        </summary>
        <div className="mobile-navigation-panel">
          <SidebarContent email={email} />
        </div>
      </details>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-divider">/</span>
            <strong>Overview</strong>
          </div>
          <div className="topbar-actions">
            <span className="connection-indicator">
              <span /> Reporting workspace
            </span>
            <span
              className="topbar-avatar"
              aria-label={`Signed in as ${email}`}
            >
              {email.slice(0, 2).toUpperCase()}
            </span>
          </div>
        </header>

        <div className="page-content">
          <section className="page-heading" aria-labelledby="page-title">
            <div>
              <div className="eyebrow">
                <span className="eyebrow-line" /> BUSINESS INTELLIGENCE
              </div>
              <h1 id="page-title">Operations overview</h1>
              <p className="page-description">
                A clearer view of how your organization is performing.
              </p>
            </div>
          </section>

          <ReportingPeriodControl />

          <section className="welcome-card" aria-labelledby="welcome-title">
            <div className="welcome-art" aria-hidden="true">
              <div className="orbit orbit-one" />
              <div className="orbit orbit-two" />
              <div className="orbit-core">
                <BrandMark />
              </div>
              <span className="orbit-dot dot-one" />
              <span className="orbit-dot dot-two" />
              <span className="orbit-dot dot-three" />
            </div>
            <div className="welcome-copy">
              <span className="welcome-kicker">YOUR OPERATIONS, IN FOCUS</span>
              <h2 id="welcome-title">Your reporting workspace is ready.</h2>
              <p>
                Once a report is generated, your organization’s performance, key
                insights, and emerging risks will come together here.
              </p>
            </div>
            <div className="welcome-index" aria-hidden="true">
              01 <span>—</span> 04
            </div>
          </section>

          <section
            className="section-intro"
            aria-labelledby="departments-title"
          >
            <div>
              <div className="section-kicker">YOUR ORGANIZATION</div>
              <h2 id="departments-title">Operational areas</h2>
            </div>
            <p>Three teams. One connected picture.</p>
          </section>

          <div
            className="department-grid"
            aria-label="Departments included in operations reporting"
          >
            <article className="department-card sales-card">
              <div className="department-top">
                <span className="department-icon sales-icon">
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M4 19V9m8 10V5m8 14v-7" />
                    <path d="M2 19h20" />
                  </svg>
                </span>
                <span className="card-arrow" aria-hidden="true">
                  ↗
                </span>
              </div>
              <div className="department-name">Sales</div>
              <p>Pipeline, revenue, and lead performance</p>
            </article>
            <article className="department-card delivery-card">
              <div className="department-top">
                <span className="department-icon delivery-icon">
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <rect x="4" y="4" width="16" height="16" rx="3" />
                    <path d="M8 9h8M8 13h5M8 17h3" />
                  </svg>
                </span>
                <span className="card-arrow" aria-hidden="true">
                  ↗
                </span>
              </div>
              <div className="department-name">Project delivery</div>
              <p>Progress, workload, and delivery health</p>
            </article>
            <article className="department-card people-card">
              <div className="department-top">
                <span className="department-icon people-icon">
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle cx="9" cy="8" r="3" />
                    <path d="M3.5 19v-1.5A4.5 4.5 0 0 1 8 13h2a4.5 4.5 0 0 1 4.5 4.5V19M16 5.5a3 3 0 0 1 0 5.8m2 2a4.5 4.5 0 0 1 2.5 4.1V19" />
                  </svg>
                </span>
                <span className="card-arrow" aria-hidden="true">
                  ↗
                </span>
              </div>
              <div className="department-name">People operations</div>
              <p>Hiring activity and workforce movement</p>
            </article>
          </div>

          <footer className="page-footer">
            <span>AI Ops Reporting</span>
            <span>Thoughtful reporting for teams that move work forward.</span>
          </footer>
        </div>
      </main>
    </div>
  );
}
