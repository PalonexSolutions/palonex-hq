"use client";
export default function InternHubError({reset}:{reset:()=>void}) {
  return <section className="shell content-page"><h1>InternHub is temporarily unavailable</h1>
    <p role="alert">If you were saving an application, check your dashboard before trying again.</p>
    <button className="button" onClick={reset}>Try again</button></section>;
}
