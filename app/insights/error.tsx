"use client";

export default function InsightsError({ reset }: { reset: () => void }) {
  return <section className="shell content-page">
    <h1>Insights is temporarily unavailable</h1>
    <p className="lede" role="alert">Please try again in a moment.</p>
    <button type="button" className="button" onClick={reset}>Try again</button>
  </section>;
}
