export default function Home() {
  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="site-header">
        <nav className="nav-shell" aria-label="Primary navigation">
          <a className="brand" href="#top" aria-label="Adura home">Adura</a>
          <div className="nav-links">
            <a href="#how-to-use">How to pray</a>
            <a href="#about">About</a>
            <a href="#resources">Resources</a>
            <a href="#contact">Contact</a>
          </div>
        </nav>
      </header>

      <main id="main-content">
        <section className="hero" id="top" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="eyebrow">Prayer, one point at a time</p>
            <h1 id="hero-title">Prepare a focused hour of prayer.</h1>
            <p className="hero-lead">
              Choose one or more categories, find a prayer point, and stay present with adjustable timers
              and an optional guided slideshow.
            </p>
            <a className="primary-action" href="#prayer-browser">Browse prayer points</a>
          </div>
          <div className="hero-card" aria-label="Prayer session preview">
            <span className="hero-card-label">Health + Family</span>
            <blockquote>
              “Father, strengthen every place that needs Your healing, peace, and restoration.”
            </blockquote>
            <div className="session-preview">
              <span>12:00 total</span>
              <span>03:00 per point</span>
            </div>
          </div>
        </section>

        <section className="content-section" id="prayer-browser" aria-labelledby="browser-title">
          <p className="eyebrow">Prayer browser</p>
          <h2 id="browser-title">Find what to pray for.</h2>
          <div className="filter-placeholder" role="search">
            <label htmlFor="category-search">Search categories</label>
            <input id="category-search" placeholder="Health, family, protection..." />
            <button type="button">Search</button>
          </div>
        </section>

        <section className="content-section" id="how-to-use" aria-labelledby="how-title">
          <p className="eyebrow">How to use Adura</p>
          <h2 id="how-title">Three simple steps.</h2>
          <ol className="step-grid">
            <li><strong>Choose</strong><span>Select one or more categories that match your prayer need.</span></li>
            <li><strong>Prepare</strong><span>Set total prayer time and time per prayer point.</span></li>
            <li><strong>Pray</strong><span>Read, pause, or let the points advance automatically.</span></li>
          </ol>
        </section>

        <section className="content-section" id="about" aria-labelledby="about-title">
          <p className="eyebrow">About Adura</p>
          <h2 id="about-title">Prayer made accessible and organized.</h2>
          <p>
            Adura began as a way to give Christians practical, Scripture-connected prayer points when they
            need guidance for sustained prayer.
          </p>
        </section>

        <section className="content-section" id="resources" aria-labelledby="resources-title">
          <p className="eyebrow">Other resources</p>
          <h2 id="resources-title">Go deeper.</h2>
          <p>Helpful books, videos, webinars, and teaching resources will be listed here.</p>
        </section>

        <section className="content-section" id="contact" aria-labelledby="contact-title">
          <p className="eyebrow">Contact</p>
          <h2 id="contact-title">We would be glad to hear from you.</h2>
          <p>Contact and team information will be available here.</p>
        </section>
      </main>
    </>
  );
}
